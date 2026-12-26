#!/usr/bin/env bash
# One-command local demo of Skyjar.
#
#   ./scripts/demo.sh
#
# Brings up the whole stack and runs the end-to-end check against the live
# Stellar testnet contract (deployments/testnet.json) with real Lightning on a
# local regtest network:
#
#   bitcoind (regtest) ──┬─ provider LDK node  (:8787 control API)
#                        └─ demo wallet node   (:8789, plays "any Lightning wallet")
#   Skyjar API (:8788, serves the web app from apps/web/dist)
#
# Safe to re-run: steps that are already up are skipped. Prerequisites:
#   - ./scripts/setup-testnet.sh has been run once (deployments/testnet.json
#     exists and the `skyjar-provider` / `skyjar-issuer` keystore keys exist)
#   - bitcoind on PATH (brew install bitcoin), cargo, node 20+
#
# Logs: $TMPDIR/skyjar-demo/*.log
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
LOGDIR="${TMPDIR:-/tmp}/skyjar-demo"
mkdir -p "$LOGDIR"
BC_DATADIR="$ROOT/skyjar-bitcoind-data"
RPC_PORT=18443
NETWORK="${STELLAR_NETWORK:-testnet}"

bc() { bitcoin-cli -regtest -datadir="$BC_DATADIR" -rpcuser=skyjar -rpcpassword=skyjar -rpcport="$RPC_PORT" "$@"; }
jget() { node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{let v=JSON.parse(d);for(const k of process.argv[1].split("."))v=v?.[k];console.log(typeof v==="string"?v:JSON.stringify(v))})' "$1"; }
wait_http() {
  local url="$1" label="$2"
  for _ in $(seq 1 120); do curl -fsS --max-time 2 "$url" >/dev/null 2>&1 && return 0; sleep 1; done
  echo "!! timed out waiting for $label ($url) — see $LOGDIR" >&2; return 1
}

# ---- 0. build what is missing ------------------------------------------------
[ -f deployments/testnet.json ] || { echo "!! run ./scripts/setup-testnet.sh first"; exit 1; }
[ -d node_modules ] || npm install --silent
[ -x services/provider/target/debug/skyjar-provider ] || (cd services/provider && cargo build --quiet)
[ -x tools/lightning-wallet/target/debug/skyjar-lightning-wallet ] || (cd tools/lightning-wallet && cargo build --quiet)
[ -d apps/web/dist ] || npm run build:web --silent

# ---- 1. bitcoind regtest -----------------------------------------------------
if ! bc getblockchaininfo >/dev/null 2>&1; then
  echo "==> starting bitcoind (regtest)"
  bitcoind -regtest -datadir="$BC_DATADIR" -rpcuser=skyjar -rpcpassword=skyjar -rpcport="$RPC_PORT" \
    -txindex -fallbackfee=0.0002 -daemon >/dev/null
  for _ in $(seq 1 30); do bc getblockchaininfo >/dev/null 2>&1 && break; sleep 1; done
fi
bc loadwallet demo >/dev/null 2>&1 || bc createwallet demo >/dev/null 2>&1 || true

# ---- 2. provider node + demo wallet node -------------------------------------
if ! curl -fsS --max-time 2 http://127.0.0.1:8787/health >/dev/null 2>&1; then
  echo "==> starting provider node (:8787)"
  RUST_LOG=info scripts/local-provider.sh >"$LOGDIR/provider.log" 2>&1 &
  wait_http http://127.0.0.1:8787/health "provider node"
fi
if ! curl -fsS --max-time 2 http://127.0.0.1:8789/health >/dev/null 2>&1; then
  echo "==> starting demo wallet node (:8789)"
  scripts/local-wallet.sh >"$LOGDIR/wallet.log" 2>&1 &
  wait_http http://127.0.0.1:8789/health "demo wallet node"
fi
PROVIDER_NODE=$(curl -fsS http://127.0.0.1:8787/node | jget node_id)
PROVIDER_HEX=$(curl -fsS http://127.0.0.1:8787/node | jget pubkey_hex)

# ---- 3. Lightning channel between the two nodes ------------------------------
has_channel() {
  curl -fsS http://127.0.0.1:8789/health | node -e '
    let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{
      const j=JSON.parse(d);
      process.exit(j.channels.some(c=>c.counterparty===process.argv[1] && c.usable) ? 0 : 1);
    })' "$PROVIDER_NODE"
}
if ! has_channel; then
  echo "==> opening a Lightning channel wallet → provider"
  WADDR=$(curl -fsS http://127.0.0.1:8789/address | jget address)
  # fund the wallet's onchain key (coinbase needs 100 confirmations to spend)
  if [ "$(bc getbalance)" = "0.00000000" ] || ! bc listunspent | grep -q "$WADDR"; then
    bc generatetoaddress 101 "$WADDR" >/dev/null
  fi
  # reuse the same onchain address if it already holds spendable coins
  curl -fsS -X POST http://127.0.0.1:8789/open-channel -H 'content-type: application/json' \
    -d "{\"node_id\":\"$PROVIDER_NODE\",\"address\":\"$WADDR\",\"amount_sats\":10000000,\"push_msat\":5000000,\"announced\":true}" >/dev/null
  sleep 2
  for _ in $(seq 1 20); do
    bc generatetoaddress 1 "$WADDR" >/dev/null
    sleep 1
    if [ "$(bc getrawmempool | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log(JSON.parse(d).length))')" = "0" ]; then break; fi
  done
  bc generatetoaddress 6 "$WADDR" >/dev/null
  for _ in $(seq 1 60); do has_channel && break; bc generatetoaddress 1 "$WADDR" >/dev/null; sleep 2; done
  has_channel || { echo "!! channel never became usable — see $LOGDIR/wallet.log"; exit 1; }
fi

# ---- 4. Skyjar API -----------------------------------------------------------
if ! curl -fsS --max-time 2 http://localhost:8788/health >/dev/null 2>&1; then
  echo "==> starting Skyjar API (:8788)"
  scripts/local-api.sh >"$LOGDIR/api.log" 2>&1 &
  wait_http http://localhost:8788/health "Skyjar API"
fi

# ---- 5. register the provider on the contract (fresh deployment only) --------
if [ "$(curl -fsS http://localhost:8788/v1/provider | jget registered)" != "true" ]; then
  echo "==> registering provider on the contract"
  CONTRACT=$(jget skyjarContract <deployments/testnet.json)
  TOKEN=$(jget usdcToken <deployments/testnet.json)
  ISSUER=$(jget usdcIssuer <deployments/testnet.json)
  PROVIDER=$(stellar keys address skyjar-provider)
  stellar tx new change-trust --source-account skyjar-provider --line "USDC:$ISSUER" --network "$NETWORK" >/dev/null 2>&1 || true
  stellar contract invoke --id "$TOKEN" --source skyjar-issuer --network "$NETWORK" -- \
    mint --to "$PROVIDER" --amount 100000000000 >/dev/null
  stellar contract invoke --id "$CONTRACT" --source skyjar-provider --network "$NETWORK" -- \
    join --provider "$PROVIDER" --node_pubkey "$PROVIDER_HEX" --deposit 500000000 >/dev/null
fi

# ---- 6. run the end-to-end check ---------------------------------------------
echo "==> running end-to-end check"
npx tsx scripts/e2e-local.ts

echo
echo "Stack is still running:"
echo "  web app   http://localhost:8788"
echo "  API       http://localhost:8788/health"
echo "  provider  http://127.0.0.1:8787/node"
echo "  wallet    http://127.0.0.1:8789/health"
echo "Next: npx tsx scripts/demo-cheat.ts   (catch-the-cheat demo)"
