//! Skyjar demo Lightning wallet.
//!
//! A second LDK node that stands in for "any other Lightning wallet" (Cash App,
//! Strike, Phoenix…) in the local demo. It exposes a tiny HTTP API to create
//! invoices, pay invoices and open a channel to the provider node.
//!
//! Env:
//!   SKYJAR_WALLET_DIR         storage dir (default ./skyjar-wallet-data)
//!   SKYJAR_ESPLORA_URL        Esplora API (empty = use bitcoind RPC below)
//!   SKYJAR_RPC_HOST/PORT/USER/PASSWORD   Bitcoin Core RPC (regtest demo)
//!   SKYJAR_RGS_URL            gossip sync (empty on regtest)
//!   SKYJAR_NETWORK            regtest | signet | testnet | bitcoin (default regtest)
//!   SKYJAR_LISTEN_ADDR        p2p listen address (default 0.0.0.0:9736)
//!   SKYJAR_HTTP_ADDR          control API (default 127.0.0.1:8789)

use std::sync::Arc;

use anyhow::Context;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::routing::{get, post};
use axum::{Json, Router};
use ldk_node::bitcoin::hashes::Hash as _;
use ldk_node::bitcoin::Network;
use ldk_node::config::Config as NodeConfig;
use ldk_node::lightning::ln::channelmanager::PaymentId;
use ldk_node::lightning::ln::msgs::SocketAddress;
use ldk_node::lightning::routing::router::RouteParametersConfig;
use ldk_node::lightning_invoice::{Bolt11Invoice, Bolt11InvoiceDescription, Description};
use ldk_node::payment::{PaymentKind, PaymentStatus};
use ldk_node::{Builder, Event, Node};
use serde::Deserialize;
use serde_json::{json, Value};

fn env_or(key: &str, default: &str) -> String {
    std::env::var(key).unwrap_or_else(|_| default.to_string())
}

fn parse_network(name: &str) -> Network {
    match name.to_lowercase().as_str() {
        "bitcoin" | "mainnet" => Network::Bitcoin,
        "testnet" => Network::Testnet,
        "signet" => Network::Signet,
        _ => Network::Regtest,
    }
}

fn build_node() -> anyhow::Result<Node> {
    let mut builder = Builder::from_config(NodeConfig::default());
    builder.set_storage_dir_path(env_or("SKYJAR_WALLET_DIR", "./skyjar-wallet-data"));
    builder.set_network(parse_network(&env_or("SKYJAR_NETWORK", "regtest")));
    let esplora = env_or("SKYJAR_ESPLORA_URL", "");
    if !esplora.is_empty() {
        builder.set_chain_source_esplora(esplora, None);
    } else {
        builder.set_chain_source_bitcoind_rpc(
            env_or("SKYJAR_RPC_HOST", "127.0.0.1"),
            env_or("SKYJAR_RPC_PORT", "18443").parse().unwrap_or(18443),
            env_or("SKYJAR_RPC_USER", "skyjar"),
            env_or("SKYJAR_RPC_PASSWORD", "skyjar"),
        );
    }
    let rgs = env_or("SKYJAR_RGS_URL", "");
    if !rgs.is_empty() {
        builder.set_gossip_source_rgs(rgs);
    }
    let listen: SocketAddress = env_or("SKYJAR_LISTEN_ADDR", "0.0.0.0:9736")
        .parse()
        .context("invalid SKYJAR_LISTEN_ADDR")?;
    builder.set_listening_addresses(vec![listen])?;
    let _ = builder.set_node_alias("skyjar-demo-wallet".to_string());
    let node = builder.build().context("failed to build LDK node")?;
    node.start().context("failed to start LDK node")?;
    Ok(node)
}

/// Auto-claim incoming invoices created with `receive` (their preimage is in
/// the payment store). Invoices created with `receive_for_hash` are failed,
/// since this wallet never holds their preimage.
async fn event_loop(node: Arc<Node>) {
    loop {
        let event = node.next_event_async().await;
        if let Event::PaymentClaimable { payment_hash, claimable_amount_msat, .. } = &event {
            let payment = node.payment(&PaymentId(payment_hash.0));
            let preimage = match payment.map(|p| p.kind) {
                Some(PaymentKind::Bolt11 { preimage: Some(p), .. }) => Some(p),
                _ => None,
            };
            let res = match preimage {
                Some(p) => node.bolt11_payment().claim_for_hash(*payment_hash, *claimable_amount_msat, p),
                None => node.bolt11_payment().fail_for_hash(*payment_hash),
            };
            if let Err(e) = res {
                eprintln!("claim/fail failed: {e:?}");
            }
        }
        if let Err(e) = node.event_handled() {
            eprintln!("event_handled: {e}");
        }
    }
}

type ApiResult = Result<Json<Value>, (StatusCode, Json<Value>)>;

fn bad(msg: impl Into<String>) -> (StatusCode, Json<Value>) {
    (StatusCode::BAD_REQUEST, Json(json!({ "error": msg.into() })))
}

fn internal(msg: impl Into<String>) -> (StatusCode, Json<Value>) {
    (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": msg.into() })))
}

fn channels_json(node: &Node) -> Vec<Value> {
    node.list_channels()
        .iter()
        .map(|c| {
            json!({
                "counterparty": c.counterparty_node_id.to_string(),
                "value_sats": c.channel_value_sats,
                "ready": c.is_channel_ready,
                "usable": c.is_usable,
            })
        })
        .collect()
}

async fn health(State(node): State<Arc<Node>>) -> Json<Value> {
    let status = node.status();
    Json(json!({
        "ok": true,
        "node_id": node.node_id().to_string(),
        "synced_height": status.current_best_block.height,
        "channels": channels_json(&node),
    }))
}

async fn balance(State(node): State<Arc<Node>>) -> Json<Value> {
    Json(json!({
        "balances": format!("{:?}", node.list_balances()),
        "channels": channels_json(&node),
    }))
}

async fn address(State(node): State<Arc<Node>>) -> ApiResult {
    let addr = node.onchain_payment().new_address().map_err(|e| internal(format!("new_address: {e:?}")))?;
    Ok(Json(json!({ "address": addr.to_string() })))
}

#[derive(Deserialize)]
struct OpenChannelReq {
    node_id: String,
    address: String,
    amount_sats: u64,
    #[serde(default)]
    push_msat: u64,
    /// Open a public (announced) channel instead of a private one.
    #[serde(default)]
    announced: bool,
}

async fn open_channel(State(node): State<Arc<Node>>, Json(req): Json<OpenChannelReq>) -> ApiResult {
    let pubkey = req.node_id.parse().map_err(|_| bad("invalid node_id"))?;
    let addr: SocketAddress = req.address.parse().map_err(|_| bad("invalid address"))?;
    let push = if req.push_msat > 0 { Some(req.push_msat) } else { None };
    let res = if req.announced {
        node.open_announced_channel(pubkey, addr, req.amount_sats, push, None)
    } else {
        node.open_channel(pubkey, addr, req.amount_sats, push, None)
    };
    res.map_err(|e| internal(format!("open_channel: {e:?}")))?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct InvoiceReq {
    msat: u64,
    #[serde(default = "default_memo")]
    memo: String,
    #[serde(default = "default_expiry")]
    expiry_secs: u32,
}

fn default_memo() -> String {
    "Skyjar demo payment".to_string()
}

fn default_expiry() -> u32 {
    3600
}

async fn invoice(State(node): State<Arc<Node>>, Json(req): Json<InvoiceReq>) -> ApiResult {
    let desc = Description::new(req.memo.clone()).map_err(|e| bad(format!("memo: {e:?}")))?;
    let inv = node
        .bolt11_payment()
        .receive(req.msat, &Bolt11InvoiceDescription::Direct(desc), req.expiry_secs)
        .map_err(|e| internal(format!("receive: {e:?}")))?;
    Ok(Json(json!({ "invoice": inv.to_string(), "payment_hash": hex::encode(inv.payment_hash().to_byte_array()) })))
}

#[derive(Deserialize)]
struct PayReq {
    invoice: String,
}

async fn pay(State(node): State<Arc<Node>>, Json(req): Json<PayReq>) -> ApiResult {
    let inv: Bolt11Invoice = req.invoice.trim().parse().map_err(|_| bad("invalid invoice"))?;
    let id = node
        .bolt11_payment()
        .send(&inv, Some(RouteParametersConfig::default()))
        .map_err(|e| internal(format!("send: {e:?}")))?;
    Ok(Json(json!({ "payment_hash": hex::encode(id.0), "status": "pending" })))
}

async fn payment(State(node): State<Arc<Node>>, Path(hash): Path<String>) -> ApiResult {
    let bytes = hex::decode(&hash).map_err(|_| bad("invalid hex"))?;
    if bytes.len() != 32 {
        return Err(bad("expected 32 bytes"));
    }
    let mut arr = [0u8; 32];
    arr.copy_from_slice(&bytes);
    let details = node.payment(&PaymentId(arr)).ok_or_else(|| (StatusCode::NOT_FOUND, Json(json!({ "error": "unknown payment" }))))?;
    let status = match details.status {
        PaymentStatus::Pending => "pending",
        PaymentStatus::Succeeded => "succeeded",
        PaymentStatus::Failed => "failed",
    };
    let preimage = match details.kind {
        PaymentKind::Bolt11 { preimage: Some(p), .. } => Some(hex::encode(p.0)),
        _ => None,
    };
    Ok(Json(json!({ "payment_hash": hash, "status": status, "preimage": preimage })))
}

fn router(node: Arc<Node>) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/balance", get(balance))
        .route("/address", get(address))
        .route("/open-channel", post(open_channel))
        .route("/invoice", post(invoice))
        .route("/pay", post(pay))
        .route("/payment/{hash}", get(payment))
        .with_state(node)
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let node = Arc::new(build_node()?);
    println!("skyjar demo wallet node: {}", node.node_id());
    {
        let node = Arc::clone(&node);
        tokio::spawn(event_loop(node));
    }
    let http_addr = env_or("SKYJAR_HTTP_ADDR", "127.0.0.1:8789");
    let listener = tokio::net::TcpListener::bind(&http_addr).await.with_context(|| format!("cannot bind {http_addr}"))?;
    println!("skyjar demo wallet API on http://{http_addr}");
    axum::serve(listener, router(Arc::clone(&node)))
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    let _ = node.stop();
    Ok(())
}
