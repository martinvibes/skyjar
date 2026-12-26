//! A Lightning node with a small private HTTP API.
//!
//! Skyjar runs this program twice: as the provider, and on test networks as a
//! stand-in for everyone else's wallet. It knows nothing about Stellar. The API
//! service decides what to pay, claim and give back, and asks for it here.

mod config;
mod events;
mod http;
mod node;
mod records;

use std::sync::Arc;

use anyhow::Context;
use tokio::signal::unix::{signal, SignalKind};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("warn,skyjar_lightning=info")).init();
    let config = config::Config::from_env()?;
    let records = Arc::new(records::Records::open(&config.dir)?);
    let node = Arc::new(node::start(&config)?);
    log::info!("{} is node {}", config.alias, node.node_id());

    tokio::spawn(events::follow(Arc::clone(&node), Arc::clone(&records)));

    let app = http::router(Arc::clone(&node), records, config.token.clone());
    let listener = tokio::net::TcpListener::bind(&config.http)
        .await
        .with_context(|| format!("cannot listen on {}", config.http))?;
    log::info!("control API on {}", config.http);
    axum::serve(listener, app).with_graceful_shutdown(asked_to_stop()).await?;

    // Channels have to be saved before the process goes away.
    node.stop().context("the node did not stop cleanly")
}

/// Ctrl-C on a laptop, SIGTERM from a container platform.
async fn asked_to_stop() {
    let mut terminate = signal(SignalKind::terminate()).expect("can listen for SIGTERM");
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = terminate.recv() => {}
    }
}
