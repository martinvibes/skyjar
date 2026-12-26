//! Builds and starts the LDK node.

use anyhow::Context;
use ldk_node::bitcoin::Network;
use ldk_node::config::Config as NodeConfig;
use ldk_node::lightning::ln::msgs::SocketAddress;
use ldk_node::{Builder, Node};

use crate::config::Config;

fn parse_network(name: &str) -> Network {
    match name.to_lowercase().as_str() {
        "bitcoin" | "mainnet" => Network::Bitcoin,
        "testnet" => Network::Testnet,
        "regtest" => Network::Regtest,
        _ => Network::Signet,
    }
}

pub fn build_node(cfg: &Config) -> anyhow::Result<Node> {
    let mut builder = Builder::from_config(NodeConfig::default());
    builder.set_log_facade_logger();
    builder.set_storage_dir_path(cfg.storage_dir.clone());
    builder.set_network(parse_network(&cfg.network));
    if !cfg.esplora_url.is_empty() {
        builder.set_chain_source_esplora(cfg.esplora_url.clone(), None);
    } else {
        builder.set_chain_source_bitcoind_rpc(
            cfg.rpc_host.clone(),
            cfg.rpc_port,
            cfg.rpc_user.clone(),
            cfg.rpc_password.clone(),
        );
    }
    if !cfg.rgs_url.is_empty() {
        builder.set_gossip_source_rgs(cfg.rgs_url.clone());
    }
    let listen: SocketAddress = cfg.listen_addr.parse().context("invalid SKYJAR_LISTEN_ADDR")?;
    builder.set_listening_addresses(vec![listen])?;
    let _ = builder.set_node_alias(cfg.node_alias.clone());

    let node = builder.build().context("failed to build LDK node")?;
    node.start().context("failed to start LDK node")?;
    Ok(node)
}
