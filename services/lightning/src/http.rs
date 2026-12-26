//! The control API. Private: every call needs the token when one is set.

use std::sync::Arc;

use axum::extract::{Path, Request, State};
use axum::http::{header, StatusCode};
use axum::middleware::{from_fn_with_state, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use ldk_node::bitcoin::hashes::{sha256, Hash as _};
use ldk_node::lightning::ln::channelmanager::PaymentId;
use ldk_node::lightning::ln::msgs::SocketAddress;
use ldk_node::lightning::routing::router::RouteParametersConfig;
use ldk_node::lightning_invoice::{Bolt11Invoice, Bolt11InvoiceDescription, Description, Sha256};
use ldk_node::lightning_types::payment::{PaymentHash, PaymentPreimage};
use ldk_node::payment::{PaymentKind, PaymentStatus};
use ldk_node::{Node, NodeError};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::records::{Held, Records};

#[derive(Clone)]
struct App {
    node: Arc<Node>,
    records: Arc<Records>,
}

pub fn router(node: Arc<Node>, records: Arc<Records>, token: Option<String>) -> Router {
    Router::new()
        .route("/invoices", post(create_invoice))
        .route("/pay", post(pay))
        .route("/payments/{hash}", get(payment))
        .route("/held", get(held))
        .route("/claim", post(claim))
        .route("/fail", post(give_back))
        .route("/address", post(new_address))
        .route("/channels", post(open_channel))
        .route("/status", get(status))
        .route_layer(from_fn_with_state(token, require_token))
        // Hosting platforms check this one, and it gives nothing away.
        .route("/health", get(|| async { Json(json!({ "ok": true })) }))
        .with_state(App { node, records })
}

// --- Errors and access -------------------------------------------------------

struct Refused(StatusCode, String);

impl IntoResponse for Refused {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

type Reply<T> = Result<Json<T>, Refused>;

fn bad_request(message: impl Into<String>) -> Refused {
    Refused(StatusCode::BAD_REQUEST, message.into())
}

fn failed(action: &str, error: impl std::fmt::Display) -> Refused {
    log::error!("{action}: {error}");
    Refused(StatusCode::BAD_GATEWAY, format!("{action}: {error}"))
}

async fn require_token(State(token): State<Option<String>>, request: Request, next: Next) -> Response {
    let sent = request.headers().get(header::AUTHORIZATION).and_then(|value| value.to_str().ok());
    match token {
        Some(token) if sent != Some(&format!("Bearer {token}")) => {
            Refused(StatusCode::UNAUTHORIZED, "missing or wrong token".into()).into_response()
        }
        _ => next.run(request).await,
    }
}

fn bytes32(text: &str) -> Result<[u8; 32], Refused> {
    let mut out = [0; 32];
    hex::decode_to_slice(text, &mut out).map_err(|_| bad_request("expected 32 bytes of hex"))?;
    Ok(out)
}

// --- Receiving ---------------------------------------------------------------

#[derive(Deserialize)]
struct NewInvoice {
    msat: u64,
    expiry_secs: u32,
    /// Hold the payment for this hash until `/claim` or `/fail`. Without it the
    /// node makes its own secret and takes the payment when it arrives.
    payment_hash: Option<String>,
    description: Option<String>,
    /// sha256 of a description that is given to the payer some other way.
    description_hash: Option<String>,
}

#[derive(Serialize)]
struct Invoice {
    invoice: String,
    payment_hash: String,
}

async fn create_invoice(State(app): State<App>, Json(new): Json<NewInvoice>) -> Reply<Invoice> {
    let description = match new.description_hash {
        Some(hash) => Bolt11InvoiceDescription::Hash(Sha256(sha256::Hash::from_byte_array(bytes32(&hash)?))),
        None => {
            let text = new.description.unwrap_or_else(|| "Skyjar".into());
            Bolt11InvoiceDescription::Direct(Description::new(text).map_err(|e| bad_request(e.to_string()))?)
        }
    };
    let payments = app.node.bolt11_payment();
    let invoice = match new.payment_hash {
        Some(hash) => payments.receive_for_hash(new.msat, &description, new.expiry_secs, PaymentHash(bytes32(&hash)?)),
        None => payments.receive(new.msat, &description, new.expiry_secs),
    }
    .map_err(|e| failed("cannot make an invoice", e))?;
    Ok(Json(Invoice { payment_hash: invoice.payment_hash().to_string(), invoice: invoice.to_string() }))
}

#[derive(Serialize)]
struct HeldNow {
    height: u32,
    payments: Vec<Held>,
}

async fn held(State(app): State<App>) -> Json<HeldNow> {
    let height = app.node.status().current_best_block.height;
    Json(HeldNow { height, payments: app.records.all_held(height) })
}

#[derive(Deserialize)]
struct Claim {
    preimage: String,
}

/// Take a held payment by revealing its secret.
async fn claim(State(app): State<App>, Json(claim): Json<Claim>) -> Reply<serde_json::Value> {
    let preimage = bytes32(&claim.preimage)?;
    let hash = sha256::Hash::hash(&preimage).to_byte_array();
    let held = app.records.held(&hex::encode(hash)).ok_or_else(not_held)?;
    app.node
        .bolt11_payment()
        .claim_for_hash(PaymentHash(hash), held.msat, PaymentPreimage(preimage))
        .map_err(|e| failed("cannot claim", e))?;
    app.records.release(&held.payment_hash).map_err(|e| failed("cannot save", e))?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct GiveBack {
    payment_hash: String,
}

/// Return a held payment to its sender.
async fn give_back(State(app): State<App>, Json(back): Json<GiveBack>) -> Reply<serde_json::Value> {
    let held = app.records.held(&back.payment_hash).ok_or_else(not_held)?;
    app.node
        .bolt11_payment()
        .fail_for_hash(PaymentHash(bytes32(&held.payment_hash)?))
        .map_err(|e| failed("cannot give the payment back", e))?;
    app.records.release(&held.payment_hash).map_err(|e| failed("cannot save", e))?;
    Ok(Json(json!({ "ok": true })))
}

fn not_held() -> Refused {
    Refused(StatusCode::NOT_FOUND, "not holding a payment for that hash".into())
}

// --- Sending -----------------------------------------------------------------

#[derive(Deserialize)]
struct Pay {
    invoice: String,
    /// Longest the payment may stay unfinished, in blocks.
    max_blocks: Option<u32>,
    max_fee_msat: Option<u64>,
}

#[derive(Default, Serialize)]
struct Payment {
    /// `pending`, `succeeded` or `failed`.
    status: &'static str,
    preimage: Option<String>,
    fee_msat: Option<u64>,
    reason: Option<String>,
}

/// Start paying an invoice, and say how that is going. Asking again for the
/// same invoice is safe: it is never paid twice. `failed` means that nothing
/// was paid and nothing will be, so it is only said when that is certain.
async fn pay(State(app): State<App>, Json(pay): Json<Pay>) -> Reply<Payment> {
    let invoice: Bolt11Invoice = pay.invoice.parse().map_err(|_| bad_request("not a Lightning invoice"))?;
    let mut route = RouteParametersConfig { max_total_routing_fee_msat: pay.max_fee_msat, ..Default::default() };
    if let Some(blocks) = pay.max_blocks {
        route.max_total_cltv_expiry_delta = blocks;
    }
    let hash = invoice.payment_hash().to_byte_array();
    match app.node.bolt11_payment().send(&invoice, Some(route)) {
        Ok(_) | Err(NodeError::DuplicatePayment) => {}
        Err(NodeError::PaymentSendingFailed | NodeError::InvalidInvoice) => {
            let reason = "No Lightning route reaches this wallet right now.".to_string();
            app.records.fail(hex::encode(hash), reason.clone()).map_err(|e| failed("cannot save", e))?;
            return Ok(Json(Payment { status: "failed", reason: Some(reason), ..Default::default() }));
        }
        // With any other trouble the payment may be on its way after all.
        Err(error) => return Err(failed("cannot say if this was sent", error)),
    }
    app.progress(hash).map(Json).ok_or_else(|| failed("cannot say if this was sent", "no record of it"))
}

async fn payment(State(app): State<App>, Path(hash): Path<String>) -> Reply<Payment> {
    let known = app.progress(bytes32(&hash)?);
    known.map(Json).ok_or_else(|| Refused(StatusCode::NOT_FOUND, "no payment for that hash".into()))
}

impl App {
    fn progress(&self, hash: [u8; 32]) -> Option<Payment> {
        let details = self.node.payment(&PaymentId(hash))?;
        let preimage = match details.kind {
            PaymentKind::Bolt11 { preimage, .. } => preimage.map(|p| hex::encode(p.0)),
            _ => None,
        };
        Some(match details.status {
            PaymentStatus::Pending => Payment { status: "pending", ..Default::default() },
            PaymentStatus::Succeeded => {
                Payment { status: "succeeded", preimage, fee_msat: details.fee_paid_msat, reason: None }
            }
            PaymentStatus::Failed => {
                Payment { status: "failed", reason: self.records.failure(&hex::encode(hash)), ..Default::default() }
            }
        })
    }
}

// --- Running the node --------------------------------------------------------

#[derive(Serialize)]
struct Status {
    node_id: String,
    network: String,
    height: u32,
    onchain_sats: u64,
    channels: Vec<Channel>,
}

#[derive(Serialize)]
struct Channel {
    peer: String,
    capacity_sats: u64,
    can_send_msat: u64,
    can_receive_msat: u64,
    usable: bool,
}

async fn status(State(app): State<App>) -> Json<Status> {
    let channels = app.node.list_channels().into_iter().map(|c| Channel {
        peer: c.counterparty_node_id.to_string(),
        capacity_sats: c.channel_value_sats,
        can_send_msat: c.outbound_capacity_msat,
        can_receive_msat: c.inbound_capacity_msat,
        usable: c.is_usable,
    });
    Json(Status {
        node_id: app.node.node_id().to_string(),
        network: app.node.config().network.to_string(),
        height: app.node.status().current_best_block.height,
        onchain_sats: app.node.list_balances().spendable_onchain_balance_sats,
        channels: channels.collect(),
    })
}

/// A Bitcoin address to fund the node with.
async fn new_address(State(app): State<App>) -> Reply<serde_json::Value> {
    let address = app.node.onchain_payment().new_address().map_err(|e| failed("cannot make an address", e))?;
    Ok(Json(json!({ "address": address.to_string() })))
}

#[derive(Deserialize)]
struct NewChannel {
    node_id: String,
    /// `host:port` of the other node.
    address: String,
    sats: u64,
    /// Given to the other side at the start, so money can flow both ways.
    #[serde(default)]
    push_msat: u64,
}

async fn open_channel(State(app): State<App>, Json(new): Json<NewChannel>) -> Reply<serde_json::Value> {
    let peer = new.node_id.parse().map_err(|_| bad_request("node_id is not a public key"))?;
    let address: SocketAddress = new.address.parse().map_err(|_| bad_request("address is not host:port"))?;
    app.node
        .open_channel(peer, address, new.sats, (new.push_msat > 0).then_some(new.push_msat), None)
        .map_err(|e| failed("cannot open the channel", e))?;
    Ok(Json(json!({ "ok": true })))
}
