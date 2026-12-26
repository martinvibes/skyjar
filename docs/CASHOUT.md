# Cash out to local currency (Paycrest) — in the works

**Status: designed and stubbed, not live.** The API lists the corridors it
will support (`GET /v1/cashout/options`), the app shows them with an
"In the works" badge, and `POST /v1/cashout` returns `501 planned` without
moving any funds. Nothing in this document pretends to have sent a naira.

Cash out is not the main idea. Skyjar is the rail between Stellar USDC and
Bitcoin Lightning; cashing out to a bank account or mobile money is the last
mile for people who receive USDC on Skyjar and want local currency.

## Why Paycrest

[Paycrest](https://www.paycrest.io/) runs an on-chain settlement protocol for
fiat payouts: a sender locks a stablecoin on-chain, a network of liquidity
providers pays the beneficiary's bank or mobile-money account locally, and the
provider is settled on-chain once the payout is confirmed. It supports the
corridors our users ask for first — Nigeria (NGN) at the top — alongside KES,
GHS, UGX, TZS, XOF, XAF, INR, CNY and AED.

## Planned flow

1. The user picks an amount, a corridor and a beneficiary (name, account
   number, institution) in **Cash out**.
2. `POST /v1/cashout` asks the API for a Paycrest order quote (amount, fee,
   rate, expiry) and returns it to the user for confirmation.
3. On confirmation the user's Stellar account signs one Soroban transaction
   that sends USDC to the Paycrest settlement address (or, later, to a Skyjar
   escrow order keyed by the Paycrest order id so a failed payout refunds via
   `refund_order`).
4. The API creates the Paycrest order with the on-chain transaction hash and
   polls (or receives a webhook for) its status: `pending` → `fulfilled` /
   `refunded`.
5. The app shows the payout status with the Paycrest order id; a refunded
   order is returned to the user's Stellar account.

## What is already in the repo

- `services/api/src/cashout.ts` — corridor list, request shape, planned
  response, and the `SKYJAR_CASHOUT_MODE` switch (`planned` by default).
- `GET /v1/cashout/options`, `POST /v1/cashout` in `services/api/src/routes.ts`.
- `apps/web/src/screens/CashOut.tsx` — corridor picker, preview, clear
  "in the works" state.
- SDK: `skyjar.cashoutOptions()`, `skyjar.cashout(request)`.

## What is left to go live

- Paycrest API credentials (`PAYCREST_API_KEY`, `PAYCREST_BASE_URL`) and a
  Paycrest recipient/account registration for the operator.
- The order create/status calls in `cashout.ts` and the escrow-order variant
  for refunds.
- Webhook endpoint with signature verification.
- Corridor and limit testing on a Paycrest sandbox.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `SKYJAR_CASHOUT_MODE` | `planned` | `live` enables the Paycrest calls |
| `PAYCREST_BASE_URL` | `https://api.paycrest.io` | Paycrest API base URL |
