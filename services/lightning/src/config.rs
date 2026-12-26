//! Settings, all from the environment. See `.env.example`.

use std::net::SocketAddr;

use anyhow::{bail, Context};
use ldk_node::bitcoin::Network;

#[derive(Clone)]
pub struct Config {
    /// Holds the node's seed and channel state. Losing it loses the money.
    pub dir: String,
    pub network: Network,
    pub chain: Chain,
    /// Rapid Gossip Sync server. Without one the node learns routes from peers.
    pub rgs_url: Option<String>,
    /// Where other Lightning nodes connect.
    pub listen: String,
    /// Where the control API listens.
    pub http: SocketAddr,
    /// Callers must send this as a bearer token.
    pub token: Option<String>,
    pub alias: String,
}

#[derive(Clone)]
pub enum Chain {
    Esplora(String),
    Bitcoind { host: String, port: u16, user: String, password: String },
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        let http: SocketAddr = var("SKYJAR_LN_HTTP", "127.0.0.1:8787").parse().context("SKYJAR_LN_HTTP")?;
        let token = optional("SKYJAR_LN_TOKEN");
        if token.is_none() && !http.ip().is_loopback() {
            bail!("SKYJAR_LN_TOKEN is required when the control API is reachable from other machines");
        }
        Ok(Self {
            dir: var("SKYJAR_LN_DIR", "./.data/provider"),
            network: network(&var("SKYJAR_LN_NETWORK", "signet"))?,
            chain: chain()?,
            rgs_url: optional("SKYJAR_LN_RGS_URL"),
            listen: var("SKYJAR_LN_LISTEN", "127.0.0.1:9735"),
            http,
            token,
            alias: var("SKYJAR_LN_ALIAS", "skyjar-provider"),
        })
    }
}

fn chain() -> anyhow::Result<Chain> {
    let Some(host) = optional("SKYJAR_BITCOIND_HOST") else {
        return Ok(Chain::Esplora(var("SKYJAR_LN_ESPLORA_URL", "https://mutinynet.com/api")));
    };
    Ok(Chain::Bitcoind {
        host,
        port: var("SKYJAR_BITCOIND_PORT", "18443").parse().context("SKYJAR_BITCOIND_PORT")?,
        user: var("SKYJAR_BITCOIND_USER", "skyjar"),
        password: var("SKYJAR_BITCOIND_PASSWORD", "skyjar"),
    })
}

fn network(name: &str) -> anyhow::Result<Network> {
    match name {
        "bitcoin" => Ok(Network::Bitcoin),
        "testnet" => Ok(Network::Testnet),
        "signet" => Ok(Network::Signet),
        "regtest" => Ok(Network::Regtest),
        other => bail!("SKYJAR_LN_NETWORK must be bitcoin, testnet, signet or regtest, not {other:?}"),
    }
}

fn optional(key: &str) -> Option<String> {
    std::env::var(key).ok().filter(|value| !value.is_empty())
}

fn var(key: &str, default: &str) -> String {
    optional(key).unwrap_or_else(|| default.to_string())
}
