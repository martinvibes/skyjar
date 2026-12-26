#!/usr/bin/env bash
# Start the Skyjar API against the local demo stack (scripts/local-demo.sh).
# Keys come from the Stellar CLI keystore by name, so no secrets sit in env files.
set -euo pipefail
cd "$(dirname "$0")/../services/api"
export SKYJAR_PROVIDER_KEY="${SKYJAR_PROVIDER_KEY:-skyjar-provider}"
export SKYJAR_ISSUER_KEY="${SKYJAR_ISSUER_KEY:-skyjar-issuer}"
export SKYJAR_MSAT_PER_USDC="${SKYJAR_MSAT_PER_USDC:-1000000}"   # demo rate: 1 USDC = 1,000 sats
export SKYJAR_PUBLIC_URL="${SKYJAR_PUBLIC_URL:-http://localhost:${PORT:-8788}}"
export SKYJAR_STATE_FILE="${SKYJAR_STATE_FILE:-$(cd ../.. && pwd)/skyjar-api-state.json}"
export SKYJAR_PROVIDER_URL="${SKYJAR_PROVIDER_URL:-http://127.0.0.1:8787}"
exec npx tsx src/index.ts
