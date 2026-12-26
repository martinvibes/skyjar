# Skyjar architecture

Skyjar is a rail, not a wallet. One Soroban contract understands Bitcoin
Lightning invoices; a small provider program turns USDC on Stellar into
Lightning payments and back; everything else (app, SDK, API, agents) sits on
top of that contract.

```
                       Lightning Network
                (Cash App, Strike, any wallet)
                         ▲          │
              pays invoice          │ pays <addr>@skyjar.xyz
                         │          ▼
┌──────────────┐   ┌──────────────────────────┐   ┌──────────────────┐
│  Skyjar app  │──▶│  Provider service (Rust) │──▶│ Skyjar contract  │
│  SDK / API   │   │  LDK node + Stellar key  │   │  (Soroban)       │
└──────────────┘   └──────────────────────────┘   └──────────────────┘
        │                                                   │
        └─────────────── USDC on Stellar ───────────────────┘
```

## The contract (`contracts/skyjar`)

No admin, no upgrade entry point, no owner. The only way money moves is the
rules below. The token (USDC) and the provider notice period are fixed in the
constructor.

### Reading a Lightning invoice on-chain

`parse_invoice(invoice) -> InvoiceInfo` (view, and used internally by `pay`
and `claim_unpaid`):

1. Decode bech32 (lowercase only), verify the checksum (bech32 constant 1).
2. Read the HRP: network (`bc`, `tb`, `bcrt`, `sb`) and optional amount with
   multiplier (`m`, `u`, `n`, `p`) → millisatoshis.
3. Read the 35-bit timestamp and walk the tagged fields: `p` (payment hash),
   `n` (payee node pubkey), `h` (description hash), `x` (expiry).
4. The signature is the last `p` field, 104 words = 65 bytes (64-byte compact
   signature + recovery id). The signed digest is
   `sha256(hrp || 5-to-8-bit packed words before the signature)`.
5. Recover the compressed secp256k1 pubkey through the Soroban host
   (`secp256k1_recover`) and check it against the `n` field when present.

That recovered key is what makes the rest safe: `pay` refuses any invoice not
signed by the provider's registered node, and `claim_unpaid` finds the
provider by the node that signed the invoice.

### Money out — USDC pays a Lightning invoice

| Step | Call | What the contract does |
|---|---|---|
| 1 | `pay(payer, provider, amount, bond, invoice, deadline)` | Both sign. Verifies the invoice is signed by the provider's node and not expired. Locks `amount` USDC from the payer and `bond` USDC from the provider, keyed by payment hash. |
| 2 | provider pays the invoice on Lightning | Off-chain. |
| 3 | `claim(preimage)` | Anyone may call. If `sha256(preimage)` matches an open payment, the provider receives `amount + bond`. The preimage is now a public receipt. |
| fail | `cancel_payment(hash)` | Provider only. Payer refunded immediately, bond returned. |
| stall | `refund_payment(hash)` | Anyone, after the deadline. Payer receives `amount + bond`. |

### Money in, locked — payment links

The receiver creates a link. Their browser generates `secret`, keeps it, and
sends only `hash = sha256(secret)` to the server. The receiver gets USDC by
revealing `secret`; until then nobody — not the provider, not the server —
can move the money. Two ways to fund the same link:

**Paid from any Lightning wallet**

1. The provider returns a Lightning invoice for that hash (a *held* invoice:
   the provider cannot collect until it learns `secret`).
2. The payer pays the invoice from any Lightning wallet.
3. The provider calls `lock(provider, receiver, amount, hash, deadline)`,
   moving USDC into the contract for `receiver`.
4. The page sees the lock on Stellar and reveals `secret`.
5. Anyone calls `claim(secret)`: USDC goes to `receiver` (fixed at lock time).
   The provider reads `secret` from the chain and collects the Lightning
   payment.
6. `return_lock(hash)` returns the USDC to the provider after the deadline if
   nobody ever claimed.

**Paid with USDC on Stellar (escrow)**

1. The payer calls `escrow(payer, receiver, amount, hash, deadline)`: their
   USDC goes into the contract under the same `Lock` record, with the payer
   standing in for the provider as the refund party. No Lightning, no bond, no
   provider signature.
2. The page sees the lock and reveals `secret` to the receiver.
3. Anyone calls `claim(secret)`: USDC goes to `receiver`.
4. `return_lock(hash)` refunds the payer after the deadline if the receiver
   never claims.

This is also why USDC-paid links do not go through the provider's own Lightning
node: LDK cannot route a self-payment in this topology, and more importantly a
custodian in the middle is exactly what Skyjar removes.

### Money in, instant — Lightning addresses

1. A wallet pays `<anything>@<domain>`. The LNURL server returns an invoice
   signed by the provider's node whose **description hash** is
   `sha256("skyjar:v1:<receiver>:<msat_per_usdc>")`.
2. The provider is paid immediately and calls
   `deliver(provider, payment_hash, receiver, amount)`, which moves USDC from
   its deposit to `receiver` and records the delivery.
3. The provider's node claims the instant invoice the moment it is claimable
   (it already knows the preimage) and then calls `deliver`. The invoice is
   never held, so the payer's Lightning payment settles at once.
4. If the provider never delivers, anyone with the receipt (`invoice` +
   `preimage`) calls `claim_unpaid(invoice, preimage, terms, receiver)`.
   The contract verifies the invoice, the preimage, the description hash and
   the terms, then pays `receiver` from the provider's deposit: the amount owed
   plus a 10% penalty. A delivery can only be recorded or clawed back once.

### Orders — anything that can fail to arrive

`order(order_id, payer, seller, amount, bond, deadline)` locks the payer's USDC
and the seller's bond. The seller calls `settle_order` when the goods arrived,
`cancel_order` to refund immediately, or anyone calls `refund_order` after the
deadline (payer gets `amount + bond`). Used for airtime and data.

### Providers

`join(provider, node_pubkey, deposit)`, `top_up`, `leave` (starts a notice
period), `withdraw` (only after the notice period). The deposit backs instant
deliveries and `claim_unpaid`; bonds for `pay` are separate and returned or
slashed per payment.

### `collect`

If a payout cannot be delivered (for example the receiver's Stellar account has
no USDC trustline yet), the contract parks the money under the owner's address
instead of failing the whole payment. `collect(owner)` sends it once the owner
can receive.

## The provider service (`services/provider`)

One Rust program that runs a Lightning node (LDK) and holds a Stellar key. It
quotes, issues invoices, pays invoices, and calls the contract. It is
replaceable: anyone can run one, and the contract never trusts it beyond its
bond and deposit.

Rules the provider follows or loses money (see `docs/THREATS.md`):

1. Check the token, amount and deadline in the contract before paying anything
   on Lightning.
2. The Stellar deadline must be longer than the longest Lightning payment hold.
3. Call `cancel_payment` immediately when a Lightning payment fails for good.
4. For money in, lock USDC only after the Lightning payment is claimable, and
   only if its claim deadline is far beyond the Stellar deadline.
5. For instant invoices, always deliver through `deliver`, never a plain
   transfer.

## The API, SDK and app

- `services/api` — HTTP API + LNURL server + web host. It prices, builds
  transactions for the provider operator, submits them, and watches the
  provider's event feed to move payment state forward. It holds no funds: the
  only key it uses is the provider operator's, read from the Stellar CLI
  keystore at startup (`SKYJAR_PROVIDER_KEY`), and every transaction it signs
  is the same contract call the operator could make by hand.
- `packages/sdk` — TypeScript client used by the app and the examples
  (`examples/payroll.ts`, `examples/agent.ts`). `lightningWallet()` gives an
  agent holding only Stellar USDC a Lightning payer interface.
- `apps/web` — the app: Pay box, Get paid, hosted payment link, airtime,
  cash out.

## What is simulated

- The contract runs on Stellar **testnet**; Lightning runs on a local
  **regtest** network in the one-command demo (`scripts/demo.sh`), or on
  **Mutinynet** (a public signet) for a shared node. Mainnet is the same code
  with mainnet parameters.
- Airtime uses a sandbox: no real top-up is sent.
- Cash out to local currency (Paycrest) is designed and stubbed, not live.

## Deployment

Current testnet deployment (`deployments/testnet.json`):

| | |
|---|---|
| Skyjar contract | `CCB2VUR7JJ7O3EL5PJKJZM2ULJLNLEXZTXDQVT2MYEX6JDDNJIZRY62X` |
| wasm sha256 | `b8523ca4048c2518d0f485595fb17ab451c6347275124425f7b4a7d2045b38d4` |
| Test USDC SAC | `CDRJIVOUMLEKC3R3KTPWWXARFIX6PACHG2NH4A3BHUMLN6ZISNRNCWAQ` |
| USDC issuer | `GDTDO37FIRQWMDU2ANZQ2NTGGIN27HDZLBVT5MHGRGJT5ERPI7IJG34K` |
| Provider operator | `GDDQP5FRLKB77NGNM47LLISL4NYRA7JASAVOZYM4E76VDMCBAAZQORC2` |

`scripts/setup-testnet.sh` performs a fresh deployment from the Stellar CLI
keystore; `scripts/demo.sh` brings up the full local stack against whatever
contract is in `deployments/testnet.json`.
