#!/usr/bin/env bash
# Start the Skyjar provider Lightning node against local regtest bitcoind.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export SKYJAR_PROVIDER_DIR="${SKYJAR_PROVIDER_DIR:-$ROOT/skyjar-provider-data-regtest}"
export SKYJAR_NETWORK="${SKYJAR_NETWORK:-regtest}"
export SKYJAR_ESPLORA_URL="${SKYJAR_ESPLORA_URL:-}"
export SKYJAR_RGS_URL="${SKYJAR_RGS_URL:-}"
export SKYJAR_RPC_HOST="${SKYJAR_RPC_HOST:-127.0.0.1}"
export SKYJAR_RPC_PORT="${SKYJAR_RPC_PORT:-18443}"
export SKYJAR_RPC_USER="${SKYJAR_RPC_USER:-skyjar}"
export SKYJAR_RPC_PASSWORD="${SKYJAR_RPC_PASSWORD:-skyjar}"
export SKYJAR_LISTEN_ADDR="${SKYJAR_LISTEN_ADDR:-127.0.0.1:9735}"
export SKYJAR_HTTP_ADDR="${SKYJAR_HTTP_ADDR:-127.0.0.1:8787}"
exec "$ROOT/services/provider/target/debug/skyjar-provider"
