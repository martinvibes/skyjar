# Skyjar demo

Two ways to see it: the command-line demo (`scripts/demo.sh`) and the web app
at http://localhost:8788. This page is also the script for the demo video.

## Setup (once)

```bash
./scripts/setup-testnet.sh   # fresh testnet contract + keys + provider
./scripts/demo.sh            # local regtest Lightning, provider, API, web, e2e
```

`demo.sh` prints four ✓ lines for the four money paths and leaves the stack
running.

## The video script (~4 minutes)

### 1. The pitch (20s)

> Cash App sends USDC to four chains. Stellar isn't one of them. Skyjar is the
> fourth rail: USDC on Stellar pays any Lightning invoice, and any Lightning
> wallet pays a Stellar address — without a custodian in the middle. One
> Soroban contract holds the money and the rules; the provider is bonded and
> replaceable.

### 2. Money out — USDC pays a Lightning invoice (50s)

Open http://localhost:8788 → **Pay**.

1. In another window, create a Lightning invoice from any wallet (for the
   video: `curl -X POST http://127.0.0.1:8789/invoice -d '{"msat":500000}'`
   — the demo wallet node plays "Cash App").
2. Paste the invoice into Pay. The ticket shows the quote: amount, fee, bond,
   rate, deadline.
3. Click **Pay**. The steps run live: lock USDC + bond on Stellar → provider
   pays the invoice → preimage revealed → provider claims. Both tx hashes are
   links to Stellar Expert.
4. Point out: the payer's balance went down by amount + fee; the provider
   could only get the USDC by revealing the preimage on-chain.

### 3. Get paid — a Lightning address that settles in USDC (60s)

**Get paid** tab.

1. Copy `<your-stellar-address>@localhost` (in production `<addr>@skyjar.xyz`).
2. From the demo wallet, pay that Lightning address 2,000 sats.
3. Show the contract call: `deliver` moved 2 USDC from the provider's deposit
   to the address. Refresh the wallet chip: balance +2 USDC.
4. Mention the receipt: `GET /v1/verify/delivery/<hash>` proves the delivery
   on-chain.

### 4. Payment link (40s)

**Get paid** → create a link for 1 USDC → open it in a second browser profile
(the payer's view).

- Pay with USDC: one `escrow` transaction; the receiver's page sees the lock
  and reveals the secret; `claim` pays the receiver. If nobody claims, the
  payer's USDC returns after the deadline.
- Or pay from any Lightning wallet: the wallet pays the held invoice, the
  provider locks USDC, the receiver claims with the secret, the provider
  collects the Lightning payment.

### 5. Catch the cheat — kill-the-provider (60s)

Terminal:

```bash
npx tsx scripts/demo-cheat.ts
```

Narrate: the provider takes a Lightning payment for an instant address and
deliberately never delivers. The payer holds the receipt (invoice + preimage).
Anyone calls `claim_unpaid`; the contract verifies the invoice signature,
preimage and committed terms, finds the provider by its node key, and pays the
receiver what was owed **plus 10%** out of the provider's deposit. Show the
deposit going down (46 → 44.9 USDC in our run) and the receiver's balance going
up (+1.10 USDC).

### 6. Agents and cash out (30s)

- `npx tsx examples/agent.ts` — an agent holding only USDC pays two
  Lightning-priced API calls through `lightningWallet()`, capped per payment.
- **Cash out** tab — Paycrest corridors, marked "in the works".

### 7. Close

> No admin. No upgrade key. No custodian. One contract that reads Lightning
> invoices, a provider that can only lose its own bond, and a way for an agent
> with USDC to pay for anything on Lightning.

## Command-line demo

```bash
./scripts/demo.sh              # brings up everything, runs the e2e check
npx tsx scripts/demo-cheat.ts  # catch-the-cheat
npx tsx examples/agent.ts      # agent paying Lightning-priced APIs
npx tsx examples/payroll.ts <invoice-or-address:usdc> ...
npm test                       # contract + API + SDK tests
```

## What to look at on-chain

| | |
|---|---|
| Contract | `CCB2VUR7JJ7O3EL5PJKJZM2ULJLNLEXZTXDQVT2MYEX6JDDNJIZRY62X` |
| Explorer | https://stellar.expert/explorer/testnet/contract/CCB2VUR7JJ7O3EL5PJKJZM2ULJLNLEXZTXDQVT2MYEX6JDDNJIZRY62X |
| Provider | `GDDQP5FRLKB77NGNM47LLISL4NYRA7JASAVOZYM4E76VDMCBAAZQORC2` |
| Provider view | `GET http://localhost:8788/v1/provider` |
