# Skyjar — the fourth rail

**Stellar USDC ⇄ Bitcoin Lightning, without a custodian in the middle.**

Cash App sends USDC to four chains. Stellar is not one of them. So we opened
the door ourselves, without asking anyone's permission and without anyone in
the middle.

Skyjar is one Soroban contract that understands Bitcoin Lightning invoices, a
small provider service that turns USDC on Stellar into Lightning payments and
back, an API, an SDK and an app. The contract holds the money and the rules;
the provider is replaceable and bonded; nobody — not Skyjar, not the provider,
not the server — can walk away with your funds.

> Hackathon: **Stellar Hacks: Full Orbit** · contract on Stellar **testnet**
> `CCB2VUR7JJ7O3EL5PJKJZM2ULJLNLEXZTXDQVT2MYEX6JDDNJIZRY62X` · every flow below
> was run end to end against this contract with real transactions.

---

## What works today

| Flow | What happens | Verified by |
|---|---|---|
| **Money out** — USDC pays any BOLT11 invoice | Payer + provider lock USDC + bond in the contract; provider pays the invoice on Lightning; anyone reveals the preimage to claim. Provider stalls → `cancel_payment` refunds at once; nobody delivers by the deadline → `refund_payment` returns amount + bond. | `scripts/e2e-local.ts` #1 |
| **Payment link paid in USDC** | Receiver's browser keeps a secret, sends only its hash. Payer escrows USDC in the contract (`escrow`). Receiver claims with the secret; unclaimed funds return to the payer after the deadline. | `scripts/e2e-local.ts` #2 |
| **Payment link paid from any Lightning wallet** | Same secret/hash. Wallet pays a held invoice; provider locks USDC; receiver claims with the secret and the provider collects the Lightning payment. | `scripts/e2e-local.ts` #3 |
| **Instant Lightning address** `<stellar-address>@domain` | LNURL invoice commits `skyjar:v1:<receiver>:<msat_per_usdc>` in its description hash; provider claims and delivers USDC from its deposit. | `scripts/e2e-local.ts` #4 |
| **Catch the cheat** | Provider takes a Lightning payment for an instant address and never delivers → anyone holding the receipt calls `claim_unpaid` and takes the amount owed **plus 10%** from the provider's deposit. | `scripts/demo-cheat.ts` |
| **Airtime / data** (sandbox) | `order` → `settle_order` / `cancel_order` / `refund_order` with the same bond-and-deadline rules. No real top-up is sent. | `apps/web` → Airtime |
| **Agents / x402** | An agent holding only Stellar USDC gets a Lightning payer via `skyjar.lightningWallet({ signer, maxUsdcPerPayment })`. | `examples/agent.ts` |
| **Payroll** | Thin SDK loop: one USDC account pays many Lightning addresses/invoices. | `examples/payroll.ts` |
| **Cash out to local currency** | Paycrest integration designed and stubbed. **In the works.** | `docs/CASHOUT.md` |

## Run it

Prerequisites: Node 20+, Rust with the `wasm32v1-none` target, the
[Stellar CLI](https://developers.stellar.org/docs/tools/developer-tools/cli/install-cli)
configured for testnet, `bitcoind` (`brew install bitcoin`).

```bash
# 1. Fresh testnet deployment: keys, test USDC, contract, provider registration
./scripts/setup-testnet.sh

# 2. One command: local regtest Lightning + provider + API + web, then the e2e check
./scripts/demo.sh

# 3. Catch-the-cheat demo (provider skimps on an instant delivery; we take its deposit)
npx tsx scripts/demo-cheat.ts
```

`scripts/demo.sh` leaves the stack running:

- **web app** — http://localhost:8788
- **API** — http://localhost:8788/health
- **provider node** — http://127.0.0.1:8787/node
- **demo Lightning wallet** — http://127.0.0.1:8789/health

On the web app, the wallet chip in the header has **+ Test USDC** (testnet
sandbox faucet) so you can try Pay, Get paid, a hosted link, Airtime and Cash
out without any setup.

### Tests

```bash
npm test          # 22 contract tests + 7 API unit tests + 2 SDK tests
npm run typecheck # API, SDK and web, strict
```

## How it works

```
                       Lightning Network
                (Cash App, Strike, any wallet)
                         ▲          │
              pays invoice          │ pays <addr>@domain
                         │          ▼
┌──────────────┐   ┌──────────────────────────┐   ┌──────────────────┐
│  Skyjar app  │──▶│  Provider service (Rust) │──▶│ Skyjar contract  │
│  SDK / API   │   │  LDK node + Stellar key  │   │  (Soroban)       │
└──────────────┘   └──────────────────────────┘   └──────────────────┘
        │                                                   │
        └─────────────── USDC on Stellar ───────────────────┘
```

- **The contract** (`contracts/skyjar`) has no admin and no upgrade entry
  point. It parses BOLT11 invoices on-chain in `no_std` Rust (bech32, tagged
  fields, secp256k1 signature recovery via the Soroban host) and only moves
  money by its own rules: `pay` / `claim` / `cancel_payment` /
  `refund_payment`, `lock` / `escrow` / `claim` / `return_lock`, `deliver` /
  `claim_unpaid`, `order` / `settle_order` / `cancel_order` / `refund_order`,
  `join` / `top_up` / `leave` / `withdraw`, `collect`.
- **The provider** (`services/provider`) runs an LDK Lightning node. It is
  bonded and replaceable: the contract never trusts it beyond its bond and
  deposit.
- **The API** (`services/api`) prices (Coinbase + Kraken median, refuses on
  wide spreads), builds transactions for the provider operator, serves the
  LNURL endpoints and hosts the web app. It holds no funds.
- **The SDK** (`packages/sdk`) is what the app, the payroll example and the
  agent example use.
- **The app** (`apps/web`) is Pay, Get paid, hosted payment link, Airtime and
  Cash out.

Full detail: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Security model and
attack-by-attack reasoning: [`docs/THREATS.md`](docs/THREATS.md).

## Repository layout

```
contracts/skyjar/         Soroban contract (Rust, no_std) + 22 tests
services/provider/        LDK Lightning node + provider control API (Rust)
services/api/             HTTP API, LNURL server, web host (Hono + TS)
packages/sdk/             @skyjar/sdk TypeScript client
apps/web/                 React app (Vite)
tools/lightning-wallet/   demo "any Lightning wallet" node for local regtest
scripts/                  setup-testnet.sh, demo.sh, e2e-local.ts, demo-cheat.ts, ...
examples/                 payroll.ts, agent.ts
deployments/testnet.json  current testnet addresses
docs/                     ARCHITECTURE, THREATS, DEMO, CASHOUT, ROADMAP
```

## In the works

- **Cash out to local currency** via [Paycrest](https://www.paycrest.io/)
  (NGN, KES, GHS, UGX, TZS, XOF, XAF, INR, CNY, AED). The API exposes
  `/v1/cashout/options` and the app shows the corridors; the order call
  returns `501 planned`. Design: [`docs/CASHOUT.md`](docs/CASHOUT.md).
- Mainnet: the same contract and provider with mainnet USDC, real Bitcoin
  liquidity and a longer notice period.

## What is simulated

- Lightning runs on a local **regtest** network in the demo (`scripts/demo.sh`).
- Airtime orders use a sandbox supplier: no real top-up is sent.
- Cash out is planned, not live.
- Test USDC is a testnet asset minted by the issuer key held in the Stellar
  CLI keystore; the sandbox faucet exists only for testnet.

## License

MIT
