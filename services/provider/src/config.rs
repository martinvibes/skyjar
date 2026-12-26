//! Environment configuration for the provider service.

#[derive(Clone, Debug)]
pub struct Config {
    /// Directory for the Lightning node's data and the provider's own state.
    pub storage_dir: String,
    /// Esplora HTTP API (Mutinynet: https://mutinynet.com/api). Preferred chain source.
    pub esplora_url: String,
    /// Bitcoin Core JSON-RPC endpoint (used only when esplora_url is empty).
    pub rpc_host: String,
    pub rpc_port: u16,
    pub rpc_user: String,
    pub rpc_password: String,
    /// Rapid Gossip Sync snapshot URL.
    pub rgs_url: String,
    /// Lightning listening address.
    pub listen_addr: String,
    /// Address the local control HTTP API binds to. Keep it on localhost.
    pub http_addr: String,
    /// Bitcoin network the node runs on: signet (Mutinynet), testnet or bitcoin.
    pub network: String,
    pub node_alias: String,
}

fn env_or(key: &str, default: &str) -> String {
    std::env::var(key).unwrap_or_else(|_| default.to_string())
}

impl Config {
    pub fn from_env() -> Self {
        Config {
            storage_dir: env_or("SKYJAR_PROVIDER_DIR", "./skyjar-provider-data"),
            esplora_url: env_or("SKYJAR_ESPLORA_URL", "https://mutinynet.com/api"),
            rpc_host: env_or("SKYJAR_RPC_HOST", "mutinynet.com"),
            rpc_port: env_or("SKYJAR_RPC_PORT", "443").parse().unwrap_or(443),
            rpc_user: env_or("SKYJAR_RPC_USER", ""),
            rpc_password: env_or("SKYJAR_RPC_PASSWORD", ""),
            rgs_url: env_or("SKYJAR_RGS_URL", "https://rgs.mutinynet.com/snapshot/0"),
            listen_addr: env_or("SKYJAR_LISTEN_ADDR", "0.0.0.0:9735"),
            http_addr: env_or("SKYJAR_HTTP_ADDR", "127.0.0.1:8787"),
            network: env_or("SKYJAR_NETWORK", "signet"),
            node_alias: env_or("SKYJAR_NODE_ALIAS", "skyjar-provider"),
        }
    }
}
