//! Starts the LDK node.

use anyhow::Context;
use ldk_node::lightning::ln::msgs::SocketAddress;
use ldk_node::{Builder, Node};

use crate::config::{Chain, Config};

pub fn start(config: &Config) -> anyhow::Result<Node> {
    let mut builder = Builder::new();
    builder.set_log_facade_logger();
    builder.set_storage_dir_path(config.dir.clone());
    builder.set_network(config.network);
    match &config.chain {
        Chain::Esplora(url) => builder.set_chain_source_esplora(url.clone(), None),
        Chain::Bitcoind { host, port, user, password } => {
            builder.set_chain_source_bitcoind_rpc(host.clone(), *port, user.clone(), password.clone())
        }
    };
    if let Some(url) = &config.rgs_url {
        builder.set_gossip_source_rgs(url.clone());
    }
    let listen: SocketAddress = config.listen.parse().ok().context("SKYJAR_LN_LISTEN is not host:port")?;
    builder.set_listening_addresses(vec![listen])?;
    builder.set_node_alias(config.alias.clone())?;

    let node = builder.build().context("cannot build the Lightning node")?;
    node.start().context("cannot start the Lightning node")?;
    Ok(node)
}
