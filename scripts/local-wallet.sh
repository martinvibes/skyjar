#!/usr/bin/env bash
# Start the demo "other Lightning wallet" node (tools/lightning-wallet) on regtest.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export SKYJAR_WALLET_DIR="${SKYJAR_WALLET_DIR:-$ROOT/skyjar-wallet-data}"
export SKYJAR_NETWORK="${SKYJAR_NETWORK:-regtest}"
export SKYJAR_ESPLORA_URL="${SKYJAR_ESPLORA_URL:-}"
export SKYJAR_RGS_URL="${SKYJAR_RGS_URL:-}"
export SKYJAR_RPC_HOST="${SKYJAR_RPC_HOST:-127.0.0.1}"
export SKYJAR_RPC_PORT="${SKYJAR_RPC_PORT:-18443}"
export SKYJAR_RPC_USER="${SKYJAR_RPC_USER:-skyjar}"
export SKYJAR_RPC_PASSWORD="${SKYJAR_RPC_PASSWORD:-skyjar}"
export SKYJAR_LISTEN_ADDR="${SKYJAR_LISTEN_ADDR:-127.0.0.1:9736}"
export SKYJAR_HTTP_ADDR="${SKYJAR_HTTP_ADDR:-127.0.0.1:8789}"
exec "$ROOT/tools/lightning-wallet/target/debug/skyjar-lightning-wallet"
