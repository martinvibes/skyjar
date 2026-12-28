# Showing Skyjar

First a [walk through it](#see-it-for-yourself) for anyone who wants to check it,
then a [script for a video](#the-video) of about three minutes. Both use the
website. From source that is `npm install && npm run dev`, and then
<http://localhost:3000>.

## See it for yourself

You need no wallet, no coins and no Lightning app. It takes about ten minutes.

| | Do this | What to look for |
|---|---|---|
| 1 | Open the app and *Sign in* | A Stellar account of your own with 100 test USDC and a Lightning address. You signed the transaction that opened it, and the provider paid for it |
| 2 | **Wallet**, *Pay a shop on Lightning* | The price before you sign. Then the transaction that locks your dollars, and the receipt that unlocks them for the provider |
| 3 | Open the payment under **Activity**, *Ask the contract about it* | Your browser reads the contract without our server, and hashes the receipt itself |
| 4 | **Wallet**, *Watch a provider do nothing* | The provider locks its bond and does nothing. After 75 seconds you have your dollars back, and 0.5 USDC more |
| 5 | **Receive**, *Ask for an amount*, *Make the invoice* | The provider locks your dollars in the contract before anyone has paid |
| 6 | *Pay it with the test wallet* | The dollars arrive in a few seconds. *Locked for you* links to the transaction that put them aside |
| 7 | **Receive**, *Catch a provider that steals* | The provider takes the bitcoin and keeps the dollars. *Make it pay* gets you 3.30 for the 3.00 it stole |
| 8 | **Links**, *New link*, and open it in a private window | A page where a customer can pay without having heard of Stellar |
| 9 | [Circle's faucet](https://faucet.circle.com): *Stellar Testnet*, and the address under **Receive**, *On Stellar* | USDC from outside arrives in your wallet, and **Activity** says who sent it. It is Circle's, so any testnet wallet can pay you, and **Send** can pay any of them |
| 10 | **Airtime**: a number that ends in `0000` | The top-up fails on purpose, and the contract gives the dollars back |

From a terminal, `npm run e2e -- https://api-production-fad32692.up.railway.app`
does all of this and more, with real transactions, in about two minutes.

## The video

**0:00 · The problem.** *The landing page.*

> Cash App can send USDC on four blockchains. Stellar isn't one of them. But Cash App
> also pays Lightning invoices, like many other wallets. So we connected USDC on
> Stellar to Lightning. This is Skyjar.

**0:20 · Pay.** *Wallet, then Send: 2 USDC to `shop`. Let the steps run.*

> I have dollars on Stellar, and the shop wants bitcoin over Lightning. I sign once. My
> dollars go into a contract, not to a company. The provider pays the shop with its own
> bitcoin, and the receipt it gets is the only thing that releases my dollars. The
> contract reads the Lightning invoice itself, on Stellar.

**0:50 · The provider disappears.** *Start the drill, cut the 75 seconds.*

> What if the provider takes my money and disappears? It can't take it. After the
> deadline the contract gives me everything back, and the provider's bond on top.

**1:15 · Get paid.** *Receive, Ask for an amount, Make the invoice, pay it, open the lock's transaction.*

> Now the other way. Before I show anyone this invoice, my dollars are already in the
> contract. The payer's receipt sets them free. So the provider can't have the bitcoin
> without me having the dollars.

**1:45 · Catch a thief.** *Receive, Catch a provider that steals.*

> A Lightning address has to answer at once, so there a deposit protects me. Let's make
> the provider steal. It took the bitcoin and I got nothing. But it signed that invoice,
> and the payer has the receipt. My browser shows both to the contract. I was owed three
> dollars, and I get three thirty, out of the thief's deposit. Nobody at Skyjar was asked.

**2:20 · For everyone.** *A payment link on a phone. Airtime. `npx tsx examples/agent.ts`.*

> A link that any Lightning wallet can pay. Airtime, simulated for now. And a wallet for
> programs: this agent only has dollars on Stellar, and buys from a web service that
> wants bitcoin, up to the limit I gave it.

**2:45 · What is real.** *The status page.*

> It runs on Stellar testnet with test money. The contract has no admin, the build is
> reproducible, and every attack we know of is written down with its test, including the
> ones we haven't solved. Try to rob us.

Before recording: sign in and make one payment, so the history is not empty. Check that **Provider** shows *Staying* and a deposit of 2,000 USDC.
