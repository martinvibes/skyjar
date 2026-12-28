# What can go wrong on purpose

Every attack we thought of, what stops it, and the test that shows it. Then what
[nothing stops](#what-nothing-stops), and the [holes in our own earlier
versions](#holes-we-found-in-our-own-work). Nobody outside the project has audited
this code.

[ARCHITECTURE.md](ARCHITECTURE.md) explains the words. In short: the *provider* swaps
USDC for bitcoin. The *receipt* is the secret behind an invoice, which the payer
gets for paying it.

Where the tests are:

- **C**: [contracts/skyjar/src/test](../contracts/skyjar/src/test), run by `npm run test:contract`
- **A**: [services/api/test](../services/api/test), run by `npm test`
- **S**: [packages/sdk/test](../packages/sdk/test), run by `npm test`
- **E**: [scripts/e2e.ts](../scripts/e2e.ts), run by `npm run e2e` with real transactions

## Paying someone over Lightning

| Attack | What stops it | Test |
|---|---|---|
| The provider takes your USDC without paying the invoice | Only the receipt releases it, and the contract compares its hash with the invoice it read itself | C `a_wrong_secret_releases_nothing` |
| The provider locks your USDC and does nothing | After the deadline anyone can have it sent back to you, with the provider's bond | C `a_missed_deadline_refunds_the_payer_with_the_bond`, E "refunds the payer and adds the bond when the provider does nothing" |
| A provider that stalled cancels at the last moment, to save its bond | After the deadline there is only the refund | C `a_provider_that_stalled_cannot_cancel_its_way_out`, A "a provider that gives up too late pays its bond, as it should" |
| Paying one invoice twice | Refused while the first payment is open or done, and for good once the receipt is known | C `an_invoice_is_paid_once`, C `an_invoice_whose_secret_is_out_cannot_be_paid_again` |
| A stranger blocks an invoice, by opening a tiny payment for it first | Payments are kept for each provider, and a provider signs its own | C `a_stranger_cannot_block_an_invoice` |
| Money is sent back while the Lightning payment is still on its way | The API never cancels a payment that may still arrive, and lets it take at most three quarters of the time there is | A "a Lightning payment that is still going is never cancelled", A "a Lightning payment has to end well before the payer can have a refund" |
| The API asks you to sign something else than it showed | The SDK builds the call itself and refuses if anything differs | S "refuses every way the request could differ", E "refuses signatures for anything but the payment that was shown" |
| The API pays another account than the one you typed | The SDK compares the two | S "never sends the money to another account than the one it was given" |
| Someone gets the provider to sign a payment out of its own pocket | The provider's own part has to match what the API built, and it can never be the payer | A "nobody can have the provider sign as the payer", A "the provider's own money is not for others to send" |

## Being paid, with the USDC locked first

| Attack | What stops it | Test |
|---|---|---|
| The provider takes the bitcoin and keeps the USDC | Taking the bitcoin gives the payer the secret, and the secret opens the lock for whoever shows it | A "keeping quiet about a locked payment gains nothing: the receipt opens the lock", E "pays out of the lock when a provider keeps a locked payment" |
| The API shows an invoice without a lock, or with one that is too small, too short or for somebody else | The SDK reads the lock from Stellar before it shows the invoice | S "a locked invoice is only shown when the contract holds the money, for you, for long enough" |
| One lock is shown for two invoices | The SDK remembers the ones it has seen | S "one lock is never taken for two invoices" |
| The provider takes the USDC back early | The contract returns nothing before the deadline, and pays out nothing after it | C `after_the_deadline_the_money_can_only_go_back` |
| A stranger makes a lock first, to block a hash | Locks are kept for each account that funds them | C `a_stranger_cannot_block_a_hash` |
| Someone asks for invoices all day, to tie up the provider's USDC | One receiver has a limit, and all locks together take at most half of what there is | A "nobody can have all the provider's USDC locked" |

## Being paid right away

This is how Lightning addresses and links work. Here the provider's deposit stands
behind the payment.

| Attack | What stops it | Test |
|---|---|---|
| The provider takes the bitcoin and delivers nothing | The receipt and the signed invoice together prove it, and the deposit pays a tenth more than was kept | C `a_provider_that_keeps_a_payment_pays_a_tenth_more`, E "makes a provider that keeps the money pay a tenth extra" |
| It delivers a crumb, or to someone else, or has another provider do it | Only the full amount, to that receiver, by that provider, for that invoice counts | C `delivering_a_crumb_does_not_get_a_provider_off`, `delivering_to_someone_else_does_not_get_a_provider_off`, `another_providers_delivery_does_not_get_a_provider_off` |
| It makes several invoices with one hash and delivers for one of them | A delivery is written down for one signed invoice | C `one_delivery_answers_for_one_invoice` |
| A payer or receiver claims from an honest provider | The delivery is on Stellar before the secret is given out, so there is nothing to claim | C `an_honest_delivery_leaves_nothing_to_claim`, A "money coming in is delivered before the secret is shown", A "nobody can be shown the secret before the receiver is paid" |
| Someone pays an invoice straight in USDC, and claims it over Lightning as well | The secret of such an invoice is destroyed | A "USDC sent straight to someone on Skyjar pays their invoice, and its secret is gone for good" |
| The provider's node moves to a new account, and old receipts are claimed again | Deliveries belong to the node that signed, not to the account | C `old_receipts_stay_answered_when_a_node_moves` |
| A note is written so that it reads like a promise | Text by people is escaped, and only the last entry can be a promise | C `text_that_looks_like_terms_is_only_text`, C `refuses_terms_it_cannot_read` |
| A receipt that belongs to another invoice | The hash does not match | C `a_claim_needs_the_real_receipt` |
| The API shows an invoice that names someone else, or one that no deposit covers | The SDK has the contract read the invoice and the deposit first | S, [checks.test.ts](../packages/sdk/test/checks.test.ts) |
| A provider that has given notice still takes payments | The SDK stops relying on a deposit a day before it can leave | S "a deposit that is about to leave covers nothing" |

## Reading invoices

| Attack | What stops it | Test |
|---|---|---|
| A changed or shortened invoice | The checksum, and the node's signature over all of it | C `refuses_a_changed_or_cut_invoice` |
| An invoice that says one node made it and is signed by another | The signer is worked out from the signature and compared | C `refuses_an_invoice_that_names_a_different_signer` |
| An invoice with two amounts, hashes or descriptions, which wallets read differently | Refused | C `refuses_an_invoice_that_can_be_read_two_ways` |

## Providers and orders

| Attack | What stops it | Test |
|---|---|---|
| Registering somebody else's Lightning node | The node has to sign the provider's Stellar address | C `nobody_can_register_a_node_that_is_not_theirs` |
| Taking the deposit out before anyone can claim | Seven days' notice | C `the_deposit_stays_until_the_notice_runs_out` |
| Giving notice once, coming back, and leaving at any moment | Adding to the deposit takes the notice back | C `topping_up_takes_an_old_notice_back` |
| Paying people out of the deposit that protects others | Deliveries and bonds come out of the provider's own balance | C `delivering_spends_the_providers_own_money_and_never_the_deposit` |
| A seller of airtime goes quiet | You get your USDC back, and its bond | C `a_seller_that_goes_quiet_loses_its_bond` |
| A stranger takes an order number first | Orders are kept for each seller | C `a_stranger_cannot_take_an_order_number` |
| Any call without the signature it needs | Refused | C `nothing_moves_without_its_owners_signature` |
| A combination of calls that nobody thought of | Hundreds of random ones, with the books compared after each | C `the_books_balance_after_hundreds_of_random_calls` |

## The server

| Attack | What stops it | Test |
|---|---|---|
| Signing in as someone else | A signature over a text with this site's name and a random number | A "signing our text opens a session", A "nothing else does" |
| Taking someone's name, or all of them | A name stays with whoever had it, and one account can have ten | A "names are made up, chosen, kept and never stolen", A "nobody can take all the names" |
| A Lightning address that leads into our own network | Only public addresses, checked and then used as checked, without redirects | A "a name that leads home is not connected to", A "tells the public internet from everything else" |
| An answer that never ends | Reading stops at a limit | A "stops reading when there is too much" |
| The API gets a new wallet to sign away more than it should | The transaction can do four things, and the SDK checks that there is nothing else in it | S "opening a wallet is all that the opening transaction can do" |
| The server stops at the worst moment | Every step can be repeated. See [Surviving a crash](ARCHITECTURE.md#surviving-a-crash) | A "a delivery just before a crash is not made twice", A "after a crash, a lock that was on its way is looked up and not sent again" |
| Stellar loses a transaction, or only seems to | The API asks the contract before it says how something ended | A "a transaction that only looked lost goes on: the contract has the money", A "a delivery that got through is paid for, even if we find out late" |
| One visitor asks for everything at once | A limit for each address | A "one visitor cannot keep the server busy" |

## What nothing stops

- **A provider that is ready to lose its good name.** When people are paid right
  away, everyone shares one deposit. A provider could keep many payments in the same
  minute, claim its own deposit through another account it owns, and leave the rest
  with nothing. C `a_provider_that_runs_off_can_take_its_deposit_along` shows it. Locked
  invoices do not have this problem, and that is why they are what Receive makes.
- **A thief that pays up.** A provider that is about to be caught can still deliver,
  and then it owes nothing extra. The receiver has their money, late.
- **A receipt that comes too late for a lock.** The provider's lock ends 144 Bitcoin
  blocks after the invoice. A payer whose payment hangs longer than that gets a
  receipt that opens nothing.
- **A payer who keeps quiet.** The receipt is with the payer. If the provider steals,
  the receiver needs it from them.
- **A provider that lies about airtime.** No contract can see a phone being topped up.
- **A bad price.** The contract does not know what bitcoin costs. The payer sees the
  price before signing and the receiver sees the amount, and that is all.
- **The API lying about who someone is.** A name or a link is whatever the API says it
  is. An address or an invoice that you got from the person themselves is not.
- **A false website.** The checks are in the code of the website. Whoever can change
  that code can leave them out.
- **An RPC server that looks first.** Opening a lock shows the secret to the Stellar
  server that passes it on. It could use it to take a Lightning payment only if it
  were on that payment's route, and the receiver is paid either way.
- **Two providers paying one invoice at the same moment.** Each has its own record
  until the receipt is known. An honest wallet does not ask two at once.
- **Tying up money for free.** Asking for locked invoices costs nothing, up to the
  limits above. Opening thousands of wallets uses up the provider's XLM.
- **Circle.** It can freeze its USDC in any account, and in the contract too. That is
  so wherever USDC is used.
- **Being seen.** Stellar is public: addresses, balances, amounts and the notes in
  invoices.
- **A mistake in the contract.** Nobody can change it, so nobody can fix it. It would
  take a new contract, and people who move to it.

An account that cannot receive USDC, because it is closed or has no trustline, does
not block anybody else. What it is owed waits in the contract, and `collect` sends it
once the account is ready (C `money_for_an_account_that_cannot_receive_waits_for_it`).

## Holes we found in our own work

Each of these was in code that we had written, deployed to testnet and thought was
finished. All are fixed, and most have a test in the tables above.

**The first contracts** (26 December)

- `deliver` paid out of the deposit to any address, so a provider could empty the
  deposit that protects everyone.
- A delivery of almost nothing blocked `claim_unpaid`.
- Anyone could block a payment hash with a tiny escrow of their own.
- An honest provider could be raced for the penalty, before its delivery was in.
- A Lightning node was registered without any proof that it was yours.
- An invoice with two payment hashes was accepted.
- A receipt could be used again on another copy of the contract.
- A note typed by a user could be read as the provider's promise.
- The contract's own settings were in storage that expires.

**Version 0.2** (found by an independent review of the code, before version 0.3)

- A provider that had stalled could cancel after the deadline and keep its bond.
- A notice to leave never ran out, so a provider could give it once and have its
  deposit free to take at any later moment.
- Moving a node to a new Stellar account made receipts that were already paid
  claimable again.
- One delivery answered for every invoice with the same payment hash.
- A stranger could block an invoice or an order number, for a fraction of a cent.
- A deadline could be so far away that a payment would never come back.
- A record could expire two weeks after a change, before anyone had to act on it.

**The API**

- It signed any transaction that a client posted. Later, when it built them itself, a
  payment could still name the provider as the *payer*, and it would have signed that.
  This one was live on the public copy for part of a day, with test money.
- It called a payment failed when its transaction arrived late, while the contract had
  the money.
- It could look for a free name forever.

**The SDK**

- It signed whatever transaction the server sent to open a wallet.
- It did not notice when the server paid a typed address or invoice to someone else.
- It accepted the deposit of a provider that was about to leave.
