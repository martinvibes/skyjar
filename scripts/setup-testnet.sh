#!/usr/bin/env bash
# Fresh Skyjar deployment on Stellar testnet using the Stellar CLI keystore.
#
#   ./scripts/setup-testnet.sh
#
# Creates (if missing) and funds three testnet keys:
#   skyjar-deployer  deploys the contract
#   skyjar-issuer    issues the test USDC asset
#   skyjar-provider  the provider operator (holds the deposit)
# Builds the wasm, deploys a test USDC Stellar Asset Contract and the Skyjar
# contract, writes deployments/testnet.json, gives the provider test USDC,
# adds its trustline and registers it on the contract (deposit 50 USDC).
#
# Requires: stellar CLI (configured for testnet), cargo with the
# wasm32v1-none target, node. Everything it creates is testnet-only.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
NETWORK="${STELLAR_NETWORK:-testnet}"
NOTICE_PERIOD="${SKYJAR_NOTICE_PERIOD:-604800}"

for k in skyjar-deployer skyjar-issuer skyjar-provider; do
  if ! stellar keys address "$k" >/dev/null 2>&1; then
    echo "==> creating and funding $k"
    stellar keys generate "$k" --network "$NETWORK" --fund
  fi
done
ISSUER=$(stellar keys address skyjar-issuer)
DEPLOYER=$(stellar keys address skyjar-deployer)
PROVIDER=$(stellar keys address skyjar-provider)

echo "==> building contract wasm"
(cd contracts && cargo build --target wasm32v1-none --release -p skyjar)
WASM="$ROOT/contracts/target/wasm32v1-none/release/skyjar.wasm"
WASM_SHA=$(shasum -a 256 "$WASM" | cut -d' ' -f1)

echo "==> uploading wasm"
HASH=$(stellar contract upload --wasm "$WASM" --source skyjar-deployer --network "$NETWORK" 2>/dev/null | tail -1)

echo "==> deploying test USDC asset contract"
TOKEN=$(stellar contract asset deploy --asset "USDC:$ISSUER" --source skyjar-issuer --network "$NETWORK" 2>/dev/null | tail -1)

echo "==> deploying Skyjar contract"
CONTRACT=$(stellar contract deploy --wasm-hash "$HASH" --source skyjar-deployer --network "$NETWORK" -- \
  --token "$TOKEN" --notice_period "$NOTICE_PERIOD" 2>/dev/null | tail -1)

echo "==> writing deployments/testnet.json"
cat > deployments/testnet.json <<JSON
{
  "network": "testnet",
  "rpcUrl": "https://soroban-testnet.stellar.org",
  "networkPassphrase": "Test SDF Network ; September 2015",
  "skyjarContract": "$CONTRACT",
  "usdcToken": "$TOKEN",
  "usdcIssuer": "$ISSUER",
  "noticePeriodSeconds": $NOTICE_PERIOD,
  "deployedAt": "$(date -u +%Y-%m-%d)",
  "deployer": "$DEPLOYER",
  "wasmSha256": "$WASM_SHA"
}
JSON

echo "==> giving the provider test USDC and a trustline"
if ! stellar tx new change-trust --source-account skyjar-provider --line "USDC:$ISSUER" --network "$NETWORK" >/dev/null 2>&1; then
  echo "    (trustline already exists)"
fi
stellar contract invoke --id "$TOKEN" --source skyjar-issuer --network "$NETWORK" -- \
  mint --to "$PROVIDER" --amount 100000000000 >/dev/null

NODE_PUBKEY="${SKYJAR_PROVIDER_NODE_PUBKEY:-}"
if [ -z "$NODE_PUBKEY" ] && curl -fsS --max-time 3 http://127.0.0.1:8787/node >/dev/null 2>&1; then
  NODE_PUBKEY=$(curl -fsS http://127.0.0.1:8787/node | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>console.log(JSON.parse(d).pubkey_hex))')
fi
if [ -n "$NODE_PUBKEY" ]; then
  echo "==> registering provider $PROVIDER (node $NODE_PUBKEY)"
  stellar contract invoke --id "$CONTRACT" --source skyjar-provider --network "$NETWORK" -- \
    join --provider "$PROVIDER" --node_pubkey "$NODE_PUBKEY" --deposit 500000000 >/dev/null
else
  echo "!! provider not registered yet: start the provider node, then run"
  echo "   SKYJAR_PROVIDER_NODE_PUBKEY=<hex from GET :8787/node> npx tsx scripts/register-provider.ts"
fi

echo
echo "Skyjar deployed"
echo "  contract: $CONTRACT"
echo "  USDC SAC: $TOKEN (issuer $ISSUER)"
echo "  provider: $PROVIDER"
echo "Next: ./scripts/demo.sh"
