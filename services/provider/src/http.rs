//! Local control API for the provider. The Skyjar API service (which holds the
//! provider's Stellar key) calls these routes to issue invoices, pay invoices
//! and claim or fail held payments. Bound to localhost by default.

use std::sync::Arc;

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::routing::{get, post};
use axum::{Json, Router};
use ldk_node::bitcoin::hashes::Hash as _;
use ldk_node::bitcoin::hashes::sha256::Hash as Sha256;
use ldk_node::lightning::ln::channelmanager::PaymentId;
use ldk_node::lightning_types::payment::{PaymentHash, PaymentPreimage};
use ldk_node::lightning::routing::router::RouteParametersConfig;
use ldk_node::lightning_invoice::{Bolt11Invoice, Bolt11InvoiceDescription, Description};
use ldk_node::Node;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::state::{now_secs, HeldPayment, InstantPayment, OutgoingPayment, Store};

#[derive(Clone)]
pub struct AppState {
    pub node: Arc<Node>,
    pub store: Arc<Store>,
}

type ApiResult = Result<Json<Value>, (StatusCode, Json<Value>)>;

fn bad(msg: impl Into<String>) -> (StatusCode, Json<Value>) {
    (StatusCode::BAD_REQUEST, Json(json!({ "error": msg.into() })))
}

fn internal(msg: impl Into<String>) -> (StatusCode, Json<Value>) {
    (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": msg.into() })))
}

fn decode_hash(hex_str: &str) -> Result<[u8; 32], (StatusCode, Json<Value>)> {
    let bytes = hex::decode(hex_str).map_err(|_| bad("invalid hex"))?;
    if bytes.len() != 32 {
        return Err(bad("expected 32 bytes"));
    }
    let mut out = [0u8; 32];
    out.copy_from_slice(&bytes);
    Ok(out)
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/node", get(node_info))
        .route("/hold-invoice", post(hold_invoice))
        .route("/instant-invoice", post(instant_invoice))
        .route("/pay", post(pay))
        .route("/claim", post(claim))
        .route("/fail", post(fail))
        .route("/payment/{hash}", get(payment))
        .route("/events", get(events))
        .with_state(state)
}

async fn health(State(s): State<AppState>) -> Json<Value> {
    Json(json!({
        "ok": true,
        "node_id": s.node.node_id().to_string(),
        "network": format!("{:?}", s.node.status()),
    }))
}

async fn node_info(State(s): State<AppState>) -> Json<Value> {
    Json(json!({
        "node_id": s.node.node_id().to_string(),
        "pubkey_hex": hex::encode(s.node.node_id().serialize()),
        "balances": format!("{:?}", s.node.list_balances()),
    }))
}

#[derive(Deserialize)]
struct HoldInvoiceReq {
    payment_hash: String,
    msat: u64,
    #[serde(default = "default_description")]
    description: String,
    #[serde(default = "default_expiry")]
    expiry_secs: u32,
}

fn default_description() -> String {
    "Skyjar payment".to_string()
}

fn default_expiry() -> u32 {
    3600
}

/// Issue an invoice that the node will not claim until `claim_for_hash` is
/// called with the preimage. Used for payment links (money in, locked).
async fn hold_invoice(State(s): State<AppState>, Json(req): Json<HoldInvoiceReq>) -> ApiResult {
    let hash = decode_hash(&req.payment_hash)?;
    let desc = Description::new(req.description.clone()).map_err(|e| bad(format!("description: {e:?}")))?;
    let invoice = s
        .node
        .bolt11_payment()
        .receive_for_hash(req.msat, &Bolt11InvoiceDescription::Direct(desc), req.expiry_secs, PaymentHash(hash))
        .map_err(|e| internal(format!("receive_for_hash: {e:?}")))?;
    let hash_hex = hex::encode(hash);
    s.store.with(|st| {
        st.held.insert(
            hash_hex.clone(),
            HeldPayment {
                payment_hash: hash_hex.clone(),
                msat: req.msat,
                description: req.description.clone(),
                status: "awaiting".to_string(),
                claim_deadline: None,
                preimage: None,
            },
        );
    });
    Ok(Json(json!({ "invoice": invoice.to_string(), "payment_hash": hash_hex })))
}

#[derive(Deserialize)]
struct InstantInvoiceReq {
    msat: u64,
    description_hash: String,
    #[serde(default = "default_expiry")]
    expiry_secs: u32,
}

/// Issue an invoice whose description hash commits to the settlement terms.
/// The node claims it automatically on arrival. Used for Lightning addresses.
async fn instant_invoice(State(s): State<AppState>, Json(req): Json<InstantInvoiceReq>) -> ApiResult {
    let hash = decode_hash(&req.description_hash)?;
    let desc_hash = ldk_node::lightning_invoice::Sha256(
        Sha256::from_slice(&hash).map_err(|_| bad("bad description hash"))?,
    );
    let invoice = s
        .node
        .bolt11_payment()
        .receive(req.msat, &Bolt11InvoiceDescription::Hash(desc_hash), req.expiry_secs)
        .map_err(|e| internal(format!("receive: {e:?}")))?;
    let payment_hash = hex::encode(invoice.payment_hash().to_byte_array());
    s.store.with(|st| {
        st.instant.insert(
            payment_hash.clone(),
            InstantPayment {
                payment_hash: payment_hash.clone(),
                msat: req.msat,
                description_hash: req.description_hash.clone(),
            },
        );
    });
    Ok(Json(json!({ "invoice": invoice.to_string(), "payment_hash": payment_hash })))
}

#[derive(Deserialize)]
struct PayReq {
    invoice: String,
    /// Cap on how long the payment may be held along the route (blocks).
    #[serde(default = "default_max_cltv")]
    max_total_cltv_expiry_delta: u32,
}

fn default_max_cltv() -> u32 {
    288
}

/// Pay a Lightning invoice. The payment is never allowed to be held longer
/// than `max_total_cltv_expiry_delta` blocks.
async fn pay(State(s): State<AppState>, Json(req): Json<PayReq>) -> ApiResult {
    let invoice: Bolt11Invoice = req.invoice.parse().map_err(|e| bad(format!("invalid invoice: {e}")))?;
    let msat = invoice.amount_milli_satoshis().ok_or_else(|| bad("invoice has no amount"))?;
    let payment_hash = hex::encode(invoice.payment_hash().to_byte_array());
    let route_params = RouteParametersConfig {
        max_total_cltv_expiry_delta: req.max_total_cltv_expiry_delta,
        ..Default::default()
    };
    // A payment link's invoice was issued by this same node as a hold invoice,
    // so LDK's payment store already has a pending inbound record under this
    // hash. Remove it before sending, otherwise send() rejects the invoice as
    // a duplicate payment. The channel manager still tracks the inbound HTLC;
    // only the store entry is dropped.
    let is_held = s.store.with(|st| st.held.contains_key(&payment_hash));
    if is_held {
        let _ = s.node.remove_payment(&PaymentId(invoice.payment_hash().to_byte_array()));
    }
    s.node
        .bolt11_payment()
        .send(&invoice, Some(route_params))
        .map_err(|e| internal(format!("send: {e:?}")))?;
    s.store.with(|st| {
        st.outgoing.insert(
            payment_hash.clone(),
            OutgoingPayment {
                payment_hash: payment_hash.clone(),
                invoice: req.invoice.clone(),
                msat,
                status: "pending".to_string(),
                preimage: None,
                fee_paid_msat: None,
                reason: None,
            },
        );
    });
    Ok(Json(json!({ "payment_hash": payment_hash, "msat": msat })))
}

#[derive(Deserialize)]
struct ClaimReq {
    payment_hash: String,
    claimable_amount_msat: u64,
    preimage: String,
}

/// Claim a held payment with the preimage learned from the Stellar lock.
async fn claim(State(s): State<AppState>, Json(req): Json<ClaimReq>) -> ApiResult {
    let hash = decode_hash(&req.payment_hash)?;
    let preimage = decode_hash(&req.preimage)?;
    s.node
        .bolt11_payment()
        .claim_for_hash(PaymentHash(hash), req.claimable_amount_msat, PaymentPreimage(preimage))
        .map_err(|e| internal(format!("claim_for_hash: {e:?}")))?;
    let hash_hex = hex::encode(hash);
    s.store.with(|st| {
        if let Some(held) = st.held.get_mut(&hash_hex) {
            held.status = "claimed".to_string();
            held.preimage = Some(req.preimage.clone());
        }
        crate::state::push_event(st, "claimed", &hash_hex, req.claimable_amount_msat, Some(req.preimage.clone()), None);
    });
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct FailReq {
    payment_hash: String,
}

/// Give a held payment back (the payer is refunded on Lightning).
async fn fail(State(s): State<AppState>, Json(req): Json<FailReq>) -> ApiResult {
    let hash = decode_hash(&req.payment_hash)?;
    s.node
        .bolt11_payment()
        .fail_for_hash(PaymentHash(hash))
        .map_err(|e| internal(format!("fail_for_hash: {e:?}")))?;
    let hash_hex = hex::encode(hash);
    s.store.with(|st| {
        if let Some(held) = st.held.get_mut(&hash_hex) {
            held.status = "failed".to_string();
        }
        crate::state::push_event(st, "failed_held", &hash_hex, 0, None, None);
    });
    Ok(Json(json!({ "ok": true })))
}

async fn payment(State(s): State<AppState>, Path(hash): Path<String>) -> Json<Value> {
    let st = s.store.snapshot();
    Json(json!({
        "held": st.held.get(&hash),
        "outgoing": st.outgoing.get(&hash),
        "instant": st.instant.get(&hash),
    }))
}

#[derive(Deserialize)]
struct EventsQuery {
    after: Option<u64>,
}

async fn events(State(s): State<AppState>, Query(q): Query<EventsQuery>) -> Json<Value> {
    let st = s.store.snapshot();
    let after = q.after.unwrap_or(0);
    let list: Vec<_> = st.events.into_iter().filter(|e| e.id > after).collect();
    Json(json!({ "events": list, "now": now_secs() }))
}
