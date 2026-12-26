//! Skyjar provider service.
//!
//! One program that runs a Lightning node (LDK) and exposes a small local
//! control API. The Skyjar API service holds the provider's Stellar key and
//! calls these routes to move money between USDC on Stellar and Lightning.
//!
//! Environment (see config.rs):
//!   SKYJAR_PROVIDER_DIR  storage directory (default ./skyjar-provider-data)
//!   SKYJAR_RPC_HOST/PORT Bitcoin Core RPC (default Mutinynet)
//!   SKYJAR_RGS_URL       rapid gossip sync (default Mutinynet)
//!   SKYJAR_HTTP_ADDR     control API bind address (default 127.0.0.1:8787)
//!   SKYJAR_NETWORK       signet | testnet | bitcoin (default signet)

mod config;
mod events;
mod http;
mod node;
mod state;

use std::sync::Arc;

use anyhow::Context;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    // RUST_LOG=ldk_node=debug shows the node's own log lines.
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("warn")).init();
    let cfg = config::Config::from_env();
    let store = Arc::new(state::Store::open(&cfg.storage_dir)?);
    let node = Arc::new(node::build_node(&cfg)?);

    println!("skyjar provider node: {}", node.node_id());

    // LDK events -> provider state + pollable log.
    {
        let node = Arc::clone(&node);
        let store = Arc::clone(&store);
        tokio::spawn(events::run(node, store));
    }

    let app = http::router(http::AppState { node: Arc::clone(&node), store });
    let listener = tokio::net::TcpListener::bind(&cfg.http_addr)
        .await
        .with_context(|| format!("cannot bind {}", cfg.http_addr))?;
    println!("skyjar provider control API on http://{}", cfg.http_addr);

    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;

    let _ = node.stop();
    Ok(())
}
