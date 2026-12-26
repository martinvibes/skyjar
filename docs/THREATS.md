# Skyjar threat model

The contract has no admin and no upgrade entry point. Every rule below is
enforced by `contracts/skyjar/src/lib.rs`; the provider service and API are
untrusted by design — they can only lose their own bond or deposit, never a
user's funds.

## Who might attack what

| Actor | Can do | Cannot do |
|---|---|---|
| **Provider** | Refuse to pay, stall, try to keep a Lightning payment without delivering | Take the payer's USDC (`pay` holds it until a preimage is revealed or the deadline passes), take locked link funds (`lock`/`escrow` fix the receiver), keep a bond (`refund_payment`), keep a deposit (`claim_unpaid`), move funds after leaving before the notice period |
| **Payer** | Pay, then try to undo it | Get USDC back after the provider revealed the preimage (`claim` is permissionless and final), reuse a payment hash (`DuplicatePayment`), pay with an expired or zero-amount invoice |
| **Receiver of a link** | Claim with the secret | Claim without it, claim twice, claim to a different address (the receiver is fixed at lock time), stop the payer from getting a refund after the deadline |
| **Lightning payer of a link** | Pay a held invoice and refuse to reveal the secret | Stop the provider from reclaiming its USDC with `return_lock` after the deadline |
| **Third party / MEV-style bot** | Watch the chain and call permissionless functions first | Profit from doing so: `claim` pays the recorded receiver/provider, `refund_*` pays the payer, `collect(owner)` pays the owner |
| **API / web server operator** | Go offline, lie about prices, censor a link page | Move funds: it holds no keys to user money. The link secret never leaves the receiver's browser until the lock is on-chain; a USDC-paid link is an `escrow` transaction the payer signs themselves |
| **Stellar account without a USDC trustline** | — | Block a payout: `payout` parks the money under `Pending(owner)` and `collect(owner)` releases it once the owner can receive |

## Attack-by-attack

### 1. The provider takes the USDC and never pays the Lightning invoice

`pay` locks `amount` from the payer and a `bond` from the provider under the
payment hash, with a `deadline` at least `MIN_DEADLINE_GAP` in the future.

- The provider's rational move is to pay the invoice, reveal the preimage with
  `claim(preimage)`, and take `amount + bond`.
- If it gives up or the Lightning payment fails, **it** calls
  `cancel_payment(hash)`: the payer is refunded at once and the bond returned.
  Refusing to call it does not help the provider — the Lightning payment has a
  hold timeout shorter than the Stellar deadline.
- If the provider stalls past the deadline, **anyone** calls
  `refund_payment(hash)`: the payer receives `amount + bond`. The provider
  loses its bond, so stalling is strictly worse than cancelling.
- The preimage is only knowable by paying the invoice; once revealed it is a
  public receipt (`GET /v1/verify/payment/:hash`).

Why the provider cannot be tricked into paying a different invoice: `pay`
parses the BOLT11 invoice on-chain (`verify_invoice`): bech32 checksum,
amount, expiry, payment hash, and the signed digest is recovered through
`secp256k1_recover`. The stored `msat` is the one the contract parsed, not one
the provider reported.

### 2. The provider collects an instant-address payment and never delivers

Instant Lightning addresses (`<stellar-address>@domain`) are the one flow where
the payer's money reaches the provider *before* the contract does anything.
The invoice commits to its terms in its description hash:
`sha256("skyjar:v1:<receiver>:<msat_per_usdc>")`.

- Honest path: the provider's node claims the invoice and calls
  `deliver(provider, payment_hash, receiver, amount)`, paid from its deposit.
- Cheat path: anyone holding the receipt (`invoice` + `preimage`) calls
  `claim_unpaid(invoice, preimage, terms, receiver)`. The contract re-parses
  the invoice, checks `sha256(preimage) == payment_hash`, checks the
  description hash equals `sha256(terms)`, parses `terms` to recover the
  receiver and rate, and finds the provider by the node key that signed the
  invoice (`ProviderByNode`). It then pays the receiver `owed + 10%` from the
  provider's deposit.
- Double-claim is impossible: both `deliver` and `claim_unpaid` write the same
  `Delivery(payment_hash)` key and fail with `AlreadyDelivered` if it exists.
- The bonus makes cheating unprofitable even if the receiver never notices:
  anyone who does notice is paid to enforce it.

Demonstrated live by `scripts/demo-cheat.ts`.

### 3. Payment-link theft

The receiver's browser generates a 32-byte secret and sends only
`sha256(secret)` to the server. The secret is revealed only after the page
observes the lock on-chain.

- A Lightning-paid link: the provider can collect the Lightning payment only
  with the secret, so it is incentivised to lock the USDC first. If it locks
  and the receiver never claims, `return_lock` returns the USDC to the
  provider after the deadline.
- A USDC-paid link: `escrow(payer, receiver, amount, hash, deadline)` takes
  the payer's USDC directly; the provider is not involved. The payer can
  reclaim with `return_lock` after the deadline if the receiver never claims.
- The secret is a bearer instrument: whoever reveals it first gets the funds
  sent to the fixed `receiver`. Sharing a link URL does not share the secret.

### 4. Transaction replay / tampering in the API

For `pay` and `escrow` the provider operator is the transaction source and fee
payer. The API builds the transaction with empty signatures; the payer signs
only its own Soroban authorization entry (`signPayTx` →
`authorizeEntry`, scoped to this contract call and expiring within ~120
ledgers). The envelope is co-signed by the provider only at submission, after
the payer's entry is attached.

- A payer's signature cannot be reused for another call: Soroban address
  credentials bind the signature to the invocation and the expiry ledger.
- A tampered transaction changes the invocation and invalidates the entry
  (`txBadAuth`).
- The provider cannot submit a different transaction with the payer's
  signature: the payer's entry only authorizes the exact call it signed.

### 5. Refund griefing and undeliverable payouts

`payout` never reverts when the recipient cannot receive USDC (no trustline).
It parks the amount under `Pending(recipient)` and anyone may call
`collect(recipient)` to push it out. `pending(owner)` is a view.

### 6. Provider exit

`leave` starts the notice period (`notice_period` seconds, fixed in the
constructor, 7 days on testnet). `withdraw` is only possible after it, and only
for the remaining deposit. In-flight bonds are separate from the deposit and
are settled by the payment/lock/order rules.

### 7. Price manipulation

Quotes use the median of Coinbase and Kraken; if the two disagree beyond the
spread limit the API refuses to quote rather than filling at a bad price. The
rate used for an instant address is committed in the invoice's description
hash, so the provider cannot deliver at a worse rate than the one the payer
saw.

### 8. Expired or zero-amount invoices

`pay` rejects zero-amount invoices (`InvoiceNoAmount`) and invoices whose
`timestamp + expiry` is already past (`InvoiceExpired`). Duplicate payment
hashes are rejected (`DuplicatePayment`); duplicate locks likewise.

## Known limitations

- Testnet only during the hackathon; the test USDC issuer and sandbox faucet
  are not part of the trust model.
- The API is a single process with JSON-file state; a production deployment
  would move state to a database and run multiple provider operators.
- Cash out via Paycrest is designed, not live (`docs/CASHOUT.md`).
- Airtime is a sandbox.
