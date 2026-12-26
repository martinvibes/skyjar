#!/bin/sh
# A private Bitcoin test chain that makes its own blocks, so the two Lightning
# nodes have a chain to stand on without waiting for anyone.
set -eu

DIR="${SKYJAR_BITCOIND_DIR:-/data}"
PORT="${SKYJAR_BITCOIND_PORT:-18443}"
USER="${SKYJAR_BITCOIND_USER:-skyjar}"
PASSWORD="${SKYJAR_BITCOIND_PASSWORD:-skyjar}"
# Who can reach it. Each takes several addresses, with spaces between them.
BIND="${SKYJAR_BITCOIND_BIND:-127.0.0.1}"
ALLOW="${SKYJAR_BITCOIND_ALLOW:-127.0.0.1}"
BLOCK_SECONDS="${SKYJAR_BLOCK_SECONDS:-60}"

for address in $BIND; do set -- "$@" "-rpcbind=$address"; done
for network in $ALLOW; do set -- "$@" "-rpcallowip=$network"; done

mkdir -p "$DIR"
bitcoind -regtest -datadir="$DIR" -server -listen=0 -fallbackfee=0.0001 -dbcache=16 -maxmempool=5 \
  -rpcport="$PORT" -rpcuser="$USER" -rpcpassword="$PASSWORD" -printtoconsole=0 "$@" &
NODE=$!
trap 'kill "$NODE"; wait "$NODE"; exit 0' INT TERM

cli() {
  bitcoin-cli -regtest -datadir="$DIR" -rpcport="$PORT" -rpcuser="$USER" -rpcpassword="$PASSWORD" "$@"
}

cli -rpcwait getblockcount >/dev/null
cli loadwallet miner >/dev/null 2>&1 || cli createwallet miner >/dev/null 2>&1 || true
ADDRESS="$(cli -rpcwallet=miner getnewaddress)"

# New coins can only be spent 100 blocks after they are mined.
if [ "$(cli -rpcwallet=miner getbalance | cut -d. -f1)" -lt 1 ]; then
  cli generatetoaddress 101 "$ADDRESS" >/dev/null
fi
echo "regtest is at block $(cli getblockcount), one new block every ${BLOCK_SECONDS}s"

while kill -0 "$NODE" 2>/dev/null; do
  sleep "$BLOCK_SECONDS" &
  wait $! || true
  cli generatetoaddress 1 "$ADDRESS" >/dev/null || true
done
