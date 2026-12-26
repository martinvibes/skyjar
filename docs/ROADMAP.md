# Skyjar roadmap

What is shipped, what is next, and what is deliberately out of scope.

## Shipped (Stellar testnet + local regtest Lightning)

- Soroban contract with no admin and no upgrade key: on-chain BOLT11 parsing
  and signature recovery; `pay` / `claim` / `cancel_payment` /
  `refund_payment`; `lock` / `escrow` / `return_lock`; `deliver` /
  `claim_unpaid`; `order` / `settle_order` / `cancel_order` / `refund_order`;
  `join` / `top_up` / `leave` / `withdraw`; `collect`.
- Provider service (Rust, LDK) with held invoices, instant invoices,
  automatic claim-and-deliver for Lightning addresses, and a control API.
- API: quotes with spread refusal, payments, payment links (Lightning and
  USDC escrow), LNURL server for Lightning addresses, receipts
  (`/v1/verify/*`), `claim-unpaid`, sandbox faucet, airtime sandbox, cash-out
  corridor listing.
- SDK: `pay`, `createLink` / `escrowLink` / `claimLink`, `claimUnpaid`,
  `lightningWallet` for agents, `sandboxFund`, `topUp`, `cashoutOptions`.
- Web app: Pay, Get paid, hosted payment link page, Airtime, Cash out.
- Demo stack: one command (`scripts/demo.sh`), e2e check, catch-the-cheat
  demo, payroll and agent examples.
- 22 contract tests, API and SDK unit tests, strict typecheck.

## Next

1. **Cash out with Paycrest** — wire the planned flow in `docs/CASHOUT.md`:
   order create, escrow-backed refund, webhook, sandbox testing.
2. **Mainnet** — mainnet USDC SAC, real Lightning liquidity and channel
   management, a longer notice period, a real domain for Lightning addresses.
3. **Multiple providers** — the contract already keys providers by address
   and node key; the API should quote across providers and pick the best
   bonded offer.
4. **Real airtime supplier** — replace the sandbox behind the existing
   `order` / `settle_order` flow.
5. **Persistent state and observability** — database-backed API state,
   structured logs, provider health alerts.

## Not in scope

- Yield, earn, staking or lending.
- A Skyjar token.
- Custody: Skyjar never holds user funds; the contract does.
- Payroll as a product — it is a thin SDK example (`examples/payroll.ts`).
