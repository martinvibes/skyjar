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

1. The payer's browser generates `secret`, keeps it, and sends only
   `hash = sha256(secret)` to the provider.
2. The provider returns a Lightning invoice for that hash (a *held* invoice:
   the provider cannot collect until it learns `secret`).
3. The payer pays the invoice from any Lightning wallet.
4. The provider calls `lock(provider, receiver, amount, hash, deadline)`,
   moving USDC into the contract for `receiver`.
5. The page sees the lock on Stellar and reveals `secret`.
6. Anyone calls `claim(secret)`: USDC goes to `receiver` (fixed at lock time).
   The provider reads `secret` from the chain and collects the Lightning
   payment.
7. `return_lock(hash)` returns the USDC to the provider after the deadline if
   nobody ever claimed.

### Money in, instant — Lightning addresses

1. A wallet pays `<anything>@<domain>`. The LNURL server returns an invoice
   signed by the provider's node whose **description hash** is
   `sha256("skyjar:v1:<receiver>:<msat_per_usdc>")`.
2. The provider is paid immediately and calls
   `deliver(provider, payment_hash, receiver, amount)`, which moves USDC from
   its deposit to `receiver` and records the delivery.
3. If the provider never delivers, anyone with the receipt (`invoice` +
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

- `services/api` — stateless HTTP API + LNURL server. Never holds keys or
  money; it prices, builds transactions and watches.
- `packages/sdk` — TypeScript client used by the app, the airtime demo and the
  agent example.
- `apps/web` — the app: Pay box, Get paid, payment link, airtime, receipts.

## What is simulated

- Lightning runs on **Mutinynet** (a public signet with 30-second blocks)
  during the hackathon; the contract runs on Stellar **testnet**.
- Airtime uses the supplier's sandbox: no real top-up is sent.
- Cash out to local currency (Paycrest) is designed and stubbed, not live.
