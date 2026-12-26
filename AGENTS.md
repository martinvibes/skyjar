# Notes for agents working on this repo

Skyjar is a rail between Stellar USDC and Bitcoin Lightning. Read
`README.md`, `docs/ARCHITECTURE.md` and `docs/THREATS.md` before changing
anything that moves money.

## Commands

| Task | Command |
|---|---|
| Typecheck API, SDK, web | `npm run typecheck` |
| Unit tests (contract, API, SDK) | `npm test` |
| Contract tests only | `cd contracts/skyjar && cargo test` |
| Build contract wasm | `cd contracts && cargo build --target wasm32v1-none --release -p skyjar` |
| Build web | `npm run build:web` |
| Build provider / demo wallet | `cd services/provider && cargo build` · `cd tools/lightning-wallet && cargo build` |
| Fresh testnet deployment | `./scripts/setup-testnet.sh` |
| Full local stack + e2e | `./scripts/demo.sh` |
| Catch-the-cheat demo | `npx tsx scripts/demo-cheat.ts` |

## Layout

```
contracts/skyjar/         Soroban contract (no_std Rust) + tests in src/test.rs
services/provider/        LDK node + control API (Rust, axum on 127.0.0.1:8787)
services/api/             Hono + TS API on :8788; config, stellar, store, watcher, routes
packages/sdk/             @skyjar/sdk (TypeScript, src is the package entry)
apps/web/                 React + Vite app, built to apps/web/dist (served by the API)
tools/lightning-wallet/   demo Lightning wallet node (regtest, :8789)
scripts/                  setup-testnet.sh, demo.sh, e2e-local.ts, demo-cheat.ts, local-*.sh
deployments/testnet.json  current testnet contract, token, issuer, wasm sha256
```

## Invariants — do not break

1. **No admin, no upgrade entry point.** The contract must never gain an owner
   that can move user funds. `token` and `notice_period` are fixed in the
   constructor.
2. **Money only leaves the contract through its rules**: `claim`,
   `cancel_payment`, `refund_payment`, `return_lock`, `settle_order`,
   `cancel_order`, `refund_order`, `withdraw`, `collect`. Every payout goes
   through `payout`, which parks undeliverable amounts in `Pending(owner)`.
3. **`deliver` and `claim_unpaid` share the `Delivery(payment_hash)` key** so
   an instant payment can only ever be settled once.
4. **Secrets never enter the repo.** `.env*` (except `.env.example`),
   `skyjar-*-data*/`, `skyjar-api-state.json` are gitignored. Stellar keys
   live in the Stellar CLI keystore (`~/.config/stellar`); the API reads them
   by name via `SKYJAR_PROVIDER_KEY` / `SKYJAR_ISSUER_KEY` at startup. Never
   print or commit a secret.
5. **The link secret never leaves the receiver's browser** until the lock is
   on-chain; only `sha256(secret)` is sent to the server.
6. **The API holds no user funds.** The provider operator is the source
   account for `pay` / `escrow` transactions and signs the final envelope at
   submit; the payer signs only its Soroban auth entry (`signPayTx`).
7. **Cash out and airtime must say what they are.** Cash out is planned
   (`501 planned`); airtime is a sandbox. Never make the UI or API claim a
   real payout happened.

## Gotchas

- Soroban transactions take exactly one operation.
- `Operation.changeTrust` limit must be `"922337203685.4775807"` (the SDK
  encodes larger values wrong); an issuer cannot hold a trustline to its own
  asset; a fresh account needs XLM (friendbot) and a trustline before a SAC
  `mint`.
- Envelope signatures are only valid from source-account signers. The
  provider is the source, so the payer signs auth entries only.
- LDK cannot route a self-payment in our topology; USDC-paid links use the
  contract's `escrow()` instead of paying the provider's own held invoice.
- The provider's `pay` handler removes a pending inbound payment record for a
  held hash before `send()` to avoid LDK `DuplicatePayment`.
- Regtest: mine 6 blocks *after* the channel funding transaction is broadcast;
  `open_channel` returns before broadcast.
- `stellar keys secret <name>` is used only inside the API process; do not
  echo it in shells or logs.

## Conventions

- Commit and push as work lands; commit messages end with
  `Co-Authored-By: Claude Code <noreply@anthropic.com>`.
- TypeScript is strict (`noUnusedLocals`, `noUnusedParameters`). Rust is
  `no_std` in the contract (`alloc` only).
- Keep modules small and single-purpose; comments explain *why*, not *what*.
