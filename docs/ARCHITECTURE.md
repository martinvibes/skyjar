# How Skyjar works

This is for people who want to read or change the code. The website explains the
same things for its users, under `/docs`. [THREATS.md](THREATS.md) is about what
can go wrong on purpose.

1. [The parts](#the-parts)
2. [Money out](#money-out)
3. [Money in, locked](#money-in-locked)
4. [Money in, right away](#money-in-right-away)
5. [Orders](#orders)
6. [Between two Skyjar wallets](#between-two-skyjar-wallets)
7. [Who signs what](#who-signs-what)
8. [Surviving a crash](#surviving-a-crash)
9. [Accounts, names and Lightning addresses](#accounts-names-and-lightning-addresses)
10. [Prices and limits](#prices-and-limits)
11. [The Lightning service](#the-lightning-service)
12. [Where it runs](#where-it-runs)
13. [Choices, and what they cost](#choices-and-what-they-cost)

## The parts

```mermaid
flowchart LR
    subgraph person[Your browser]
        site[apps/web] --> sdk[packages/sdk]
    end
    subgraph provider[The provider]
        api[services/api] --> node[services/lightning]
    end
    sdk -- "what to pay, signatures" --> api
    sdk -- "reads and checks" --> contract
    api -- transactions --> contract[contracts/skyjar]
    node <-- "invoices, payments, receipts" --> ln((Lightning))
    contract --- stellar((Stellar))
```

- **The contract** holds the money and has the rules. No admin, no upgrade.
- **The provider** has USDC on Stellar and bitcoin on Lightning, and swaps one for
  the other. It is a Stellar account, a Lightning node and a server. Anyone can be
  one: `join` takes a deposit and a signature by the Lightning node.
- **The API** is the provider's server. It works out prices, builds transactions,
  and answers for Lightning addresses. It never has anybody else's key.
- **The SDK** is the user's side. It checks everything before it signs. The
  website is a user interface on top of it.

A Lightning invoice has a **payment hash**, and whoever gets paid gives out the
secret behind it, the **preimage**. In this document that is the *receipt*. The
contract checks `sha256(receipt) == payment hash`, and everything follows from it.

## Money out

You pay a Lightning invoice from USDC. In the contract this is `pay`, then one of
`claim`, `cancel_payment` and `refund_payment`.

1. `POST /v1/payments` finds out who is meant ([recipients.ts](../services/api/src/flows/recipients.ts)),
   gets an invoice if it was an address, works out a price, and returns the call to sign.
2. The SDK builds the same call from the payment it was shown and compares the two.
   Then the wallet signs.
3. The provider signs its part, and one transaction puts the payer's USDC and the
   provider's bond in the contract. The contract reads the invoice text itself:
   checksum, payment hash, amount, expiry, signature.
4. The provider pays the invoice over Lightning and gets the receipt.
5. `claim` shows the receipt. The provider gets the USDC and its bond.

```mermaid
stateDiagram-v2
    [*] --> signing
    signing --> submitted: the payer signed
    signing --> [*]: nobody signed for 5 minutes
    submitted --> locked: the contract has the money
    submitted --> failed: Stellar said no
    locked --> paying: asked our node to pay
    paying --> paid: receipt
    paid --> settled: claim
    paying --> cancelling: Lightning gave up for certain
    locked --> cancelling: too little time left
    cancelling --> refunded: cancel_payment
    cancelling --> refunding: past the deadline
    refunding --> refunded: refund_payment
```

These are the states in [payments.ts](../services/api/src/flows/payments.ts). A
deadline is 48 hours away. The Lightning payment may use at most three quarters of
the time that is left, so it has ended well before the payer can ask for a refund.
A Lightning payment that *may* still arrive is never cancelled on Stellar.

## Money in, locked

This is what the Receive screen does by default. Here the USDC is in the contract
before anyone sees the invoice.

1. The provider's node makes an invoice for a secret that the provider made up.
2. `lock` puts the USDC in the contract, for one receiver, under the invoice's hash.
3. The receiver's SDK reads the lock from Stellar. It wants to see its own address,
   the full amount, and a deadline at least an hour after the invoice runs out.
   Only then does it show the invoice.
4. Someone pays. The provider's node *holds* the payment: it has arrived, but
   taking it needs the secret, which also gives it to the payer.
5. The provider calls `claim_lock` with the secret, and the receiver is paid.
6. The provider takes the Lightning payment.

If the provider skips step 5, the payer still gets the secret in step 6, and anyone
who has it can call `claim_lock`. If nobody pays, `return_lock` gives the USDC back
after the deadline, which is 144 Bitcoin blocks after the invoice, and never less
than two hours.

One receiver can have at most one largest payment locked, and all locks together at
most half of the provider's USDC. See [locks.ts](../services/api/src/flows/locks.ts).

## Money in, right away

A Lightning address has to answer whoever asks, at once. Locking USDC for everyone
who looks at an address would let anyone tie up all of the provider's money. So
addresses and links work with a deposit instead.

1. The invoice commits to a short text, the **terms**: the receiver, the rate and the
   contract. Its description hash is `sha256(terms)`, and the provider's node signs it.
   For a Lightning address this text is the standard LNURL metadata, so the payer's
   wallet compares it with the invoice too.
2. Someone pays, and the provider's node holds the payment.
3. The provider calls `deliver`. It pays the receiver out of the provider's own
   money and writes down which invoice that was for.
4. Only when that is on Stellar does the provider take the Lightning payment.

```mermaid
stateDiagram-v2
    [*] --> waiting
    waiting --> held: someone paid
    waiting --> expired: 15 minutes, and one more
    held --> delivered: deliver or claim_lock is on Stellar
    held --> returning: too little time, or Stellar said no
    delivered --> settled: took the Lightning payment
    returning --> returned: the payer has the money back
```

These are the states in [incoming.ts](../services/api/src/flows/incoming.ts), for
both kinds of invoice.

The order of steps 3 and 4 is what makes theft visible. A receipt without a
delivery can only mean that the provider kept the money. `claim_unpaid` takes the
invoice, the receipt and the terms, and checks that

- the receipt opens the invoice,
- the invoice was signed by the node of a registered provider,
- the terms are the ones it was signed for, and name this contract, and
- the contract has no delivery of the full amount to that receiver for that invoice.

Then it pays what is missing and a tenth on top, out of the deposit. If the deposit
is too small, it pays what there is and remembers the rest.

The terms look like this. The promise comes last, and text that people typed is
escaped before it, so a note cannot pretend to be a promise
([terms.rs](../contracts/skyjar/src/terms.rs)):

```json
[["text/plain","Pay ada on Skyjar"],
 ["text/identifier","ada@skyjar.vercy.fun"],
 ["application/skyjar","v1:<contract>:<receiver>:<msat per USDC>"]]
```

`owed = msat × 10,000,000 ÷ msat per USDC`, rounded down, in units of 0.0000001 USDC.

## Orders

Airtime leaves no receipt that a contract could check. `order` holds the payer's
USDC and a bond, and the seller itself says how it went: `settle_order` or
`cancel_order`. If it says nothing before the deadline, `refund_order` gives the
payer both. So orders protect against a seller that goes quiet, not against one
that lies. The top-ups here are simulated ([airtime.ts](../services/api/src/flows/airtime.ts)).

## Between two Skyjar wallets

A name, a link, a Stellar address or an invoice that belongs to another Skyjar
wallet needs no provider. The payer signs a plain USDC transfer to the receiver,
and it costs nothing.

There is one trap. If USDC went straight to the receiver of an invoice, the
contract has no delivery for it, and that looks exactly like a theft. So the API
destroys the secret of such an invoice. It can never be paid over Lightning after
that, and nobody can use it against the provider.

## Who signs what

| Signature | By | Allows |
|---|---|---|
| A Soroban authorization for `pay`, `order` or a USDC transfer | The payer | That one call, with those amounts, for about three minutes |
| The same call | The provider | Its bond. The provider signs only if every other entry in the transaction is exactly the one it built |
| The transaction | One of the provider's 22 channel accounts | The network fee |
| The transaction that opens a wallet | The new account | Holding USDC. The provider pays for the account's reserves |
| A text that names the site and a random number | Anyone signing in | A session for seven days, which can read history and change names and links, but not move money |
| An invoice | The provider's Lightning node | Being held to its terms |

`claim`, `refund_payment`, `claim_lock`, `return_lock`, `claim_unpaid`,
`refund_order` and `collect` need no signature by anyone in particular. The proof is
in the arguments, or the deadline has passed. The website sends them from a
throwaway account ([check.ts](../apps/web/lib/check.ts)), so they work without us.

Before it signs, the SDK

- builds the call from what the user was shown, and refuses if the server's differs
  ([signer.ts](../packages/sdk/src/signer.ts)),
- checks that an account or an invoice the user typed is the one being paid
  ([client.ts](../packages/sdk/src/client.ts)),
- checks an invoice, its terms, its lock and the deposit against the contract before
  showing it to a receiver ([checks.ts](../packages/sdk/src/checks.ts)), and
- lets the transaction that opens a wallet do only the four things that takes.

The contract's address is part of the SDK, so a server cannot name another one.

An account can have only one transaction on its way, and a contract call has to be
alone in its transaction. So the provider has ten **channel accounts** that send its
payments and twelve that open wallets, all derived from its key
([channels.ts](../services/api/src/stellar/channels.ts)).

## Surviving a crash

Everything that moves money is a row in SQLite with a state. For each state there is
one step ([flow.ts](../services/api/src/flows/flow.ts)). A step does one thing and
then moves the row to the next state. The server looks at all open rows every
second, and retries a step that failed after one second, then ever more slowly up to
30. After a restart it goes on where it was.

So each step can happen twice, and has to be safe to repeat:

- **Stellar.** The hash of a transaction is saved before it is sent. After a crash
  the hash is looked up first. A transaction is valid for a minute, so after that it
  is certain whether it happened. When it counts, the contract itself is asked.
- **Lightning.** Asking the node to pay an invoice again gives the first payment's
  outcome. The node keeps held payments and their outcomes in a file of its own.
- **The database** is written through to the disk (`synchronous = FULL`) before
  anything is sent. It remembers which contract it belongs to, and forgets
  payments, but not names and links, when it is pointed at another one.

## Accounts, names and Lightning addresses

Signing in means signing a text. `packages/sdk` has one `Signer` interface, and the
site has three ways to fill it: Privy, a Stellar wallet, and a key made in the
browser ([components/session](../apps/web/components/session)). Privy only signs a
hash. The key never leaves it, and our server never sees it.

Everyone gets a made-up name at first and can choose another. `name@host` is a
Lightning address: `/.well-known/lnurlp/<name>` answers for it. A Stellar address
and a Nigerian phone number work in the place of a name. The rate in the answer has
to be the rate in the invoice that follows, and the server does not keep a record of
everyone who asked. So the rate travels in the callback's address, sealed with a key
only the server has ([seal.ts](../services/api/src/seal.ts)). Sessions and the
sandbox's paid passes are sealed in the same way.

## Deposits from outside

Anyone can send USDC to someone's Stellar address without going near Skyjar. Nobody
tells the API about it, so it reads along with every USDC transfer on Stellar, keeps
the ones that went to someone it knows, and remembers how far it has read
([deposits.ts](../services/api/src/stellar/deposits.ts)). This is only for the list of
what happened. What someone has is always asked from Stellar itself.

## Prices and limits

The price of bitcoin is the middle one of Coinbase, Kraken and Bitstamp. At least two
have to agree within 1%, and a price older than five minutes is not used. The fee is
0.5%. The largest payment is 500 USDC, and a payment right away is never larger than
ten elevenths of the deposit, so that the deposit covers it with the tenth on top
([rates.ts](../services/api/src/money/rates.ts),
[provider.ts](../services/api/src/money/provider.ts)).

## The Lightning service

[services/lightning](../services/lightning) is one Rust program around LDK Node with a
small HTTP API: make an invoice for a given hash, hold, take or refuse a payment, and
pay an invoice. It runs twice. One is the provider's node. The other is the test
wallet, which plays everyone else, so that people can try this alone. The API keeps
the channel between them balanced ([liquidity.ts](../services/api/src/sandbox/liquidity.ts)).

The dollars are Circle's test USDC. Nobody but Circle can make it, so the API buys
what it gives away on Stellar's own exchange, with test XLM from the network's faucet
([dollars.ts](../services/api/src/sandbox/dollars.ts)).

Both follow a private Bitcoin chain that makes a block every minute or so
([services/bitcoind](../services/bitcoind)). With other settings the same program
joins Mutinynet, a public test network.

## Where it runs

The API, the two nodes and `bitcoind` run on Railway, each with its own disk
([.railway/railway.ts](../.railway/railway.ts)). The website is a Next.js server
without any state. Browsers talk to the API directly. The website passes `/v1` and
`/.well-known/lnurlp` on to it as well, because a Lightning address needs both on
the same host.

`docker compose up --build` runs the same images on one machine, with a contract of
its own. On Stellar testnet the contract's address, its code's hash and its provider
are in [testnet.json](../packages/sdk/deployments/testnet.json).

## Choices, and what they cost

| We chose | Because | It costs |
|---|---|---|
| To read whole invoices in the contract | Nobody has to be believed about what an invoice says, and `claim_unpaid` would not be possible otherwise | A large part of each call's computing limit, and a parser that has to be right |
| No admin and no upgrade | Nobody can change the rules under people's money | A mistake needs a new contract, as it did twice already |
| One transaction for the payer's money and the provider's bond | Neither can be stuck waiting for the other | Two signatures on one transaction, and more code to get that right |
| A deposit for addresses, and locks for invoices | An address can answer at once, and an invoice does not depend on the size of a deposit | Two ways to be paid, which have to be explained |
| The provider makes the secret, not the receiver | You can be paid while you are offline | The receipt is with the payer, and the receiver has to get it from them if something goes wrong |
| A deadline of 48 hours | Lightning payments can hang, and an honest provider must not lose its bond for that | It is also the longest that a provider can keep your money waiting |
| SQLite and one server | One provider is one set of money, and one process that moves it is simple to reason about | The provider is offline while the server restarts. Money that is on its way waits |
| A test wallet on our own chain | Anyone can try everything in minutes | Real wallets cannot join in yet |
