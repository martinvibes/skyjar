<p align="center">
  <img src="docs/media/logo.svg" width="88" alt="Skyjar logo" />
</p>

<h1 align="center">Skyjar</h1>

<p align="center"><b>Pay anyone on Bitcoin's Lightning network from USDC on Stellar. Get paid in USDC from any Lightning wallet.</b><br/>A Soroban contract holds the money, instead of a company.</p>

<p align="center">
  <a href="https://youtu.be/1_e03GDDLyQ"><img alt="Watch the demo video, 2 minutes 54 seconds" src="https://img.shields.io/badge/demo%20video-2%3A54-FFAC2E?style=flat-square&labelColor=0b0b0a&logo=youtube&logoColor=white" /></a>
  <a href="https://skyjar.vercy.fun"><img alt="Live on Stellar testnet" src="https://img.shields.io/badge/live-Stellar%20testnet-FFAC2E?style=flat-square&labelColor=0b0b0a" /></a>
  <a href="#testnet-proof"><img alt="The contract has no admin and no upgrade" src="https://img.shields.io/badge/contract-no%20admin%2C%20no%20upgrade-edebe4?style=flat-square&labelColor=0b0b0a" /></a>
  <a href="#testnet-proof"><img alt="Circle's own USDC" src="https://img.shields.io/badge/dollars-Circle%20USDC-edebe4?style=flat-square&labelColor=0b0b0a" /></a>
  <a href="#testnet-proof"><img alt="Locked to settled in 5 seconds" src="https://img.shields.io/badge/lock%20to%20settle-5%20s-FFAC2E?style=flat-square&labelColor=0b0b0a" /></a>
  <a href="https://github.com/martinvibes/skyjar/actions/workflows/ci.yml"><img alt="CI status" src="https://img.shields.io/github/actions/workflow/status/martinvibes/skyjar/ci.yml?branch=main&style=flat-square&labelColor=0b0b0a&label=CI" /></a>
  <img alt="185 tests passing" src="https://img.shields.io/badge/tests-185%20passing-edebe4?style=flat-square&labelColor=0b0b0a" />
  <a href="#licence"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-edebe4?style=flat-square&labelColor=0b0b0a" /></a>
</p>

<p align="center">
  <a href="https://skyjar.vercy.fun"><b>Live app</b></a> ·
  <a href="https://youtu.be/1_e03GDDLyQ"><b>Demo video</b></a> ·
  <a href="https://skyjar.vercy.fun/docs"><b>Docs</b></a> ·
  <a href="#60-second-tour-for-judges"><b>60-second tour</b></a> ·
  <a href="#testnet-proof"><b>Testnet proof</b></a> ·
  <a href="#see-it"><b>Screenshots</b></a> ·
  <a href="#security-model"><b>Security</b></a> ·
  <a href="#honest-limits"><b>Honest limits</b></a>
</p>

<p align="center">
  <a href="https://skyjar.vercy.fun"><img src="docs/media/banner.jpg" width="100%" alt="Skyjar: dollars on Stellar that can pay anyone on Lightning, with a contract holding the money, instead of a company" /></a>
</p>

Cash App can [send USDC on four blockchains](https://www.theblock.co/news/business/2026-05-27-cash-app-lets-users-send-usdc-stablecoins-on-chains-like-solana-and-ethereum-402784),
and Stellar is not one of them. But Cash App also pays Lightning invoices, and so do many other wallets. Skyjar connects
Stellar USDC to Lightning, so Stellar dollars can reach all of them, and none of them has to add Stellar first.

| Who | What Skyjar gives them |
|---|---|
| **Someone with USDC on Stellar** | Pays any Lightning invoice, Lightning address or `$cashtag`. No bitcoin and no XLM needed. |
| **Someone who wants to be paid** | A name that is a Lightning address, QR codes and payment links. Bitcoin is sent, USDC arrives. |
| **A program or an AI agent** | A wallet with a spending limit that pays for web services by itself, through the SDK. |
| **Someone who trusts nobody** | A contract that pays out only for proof. A provider that stalls loses its bond. One that steals pays back more than it took. |

Built for **Stellar Hacks: Full Orbit**.

- Live app: https://skyjar.vercy.fun
- Demo video: https://youtu.be/1_e03GDDLyQ (2 minutes 54 seconds)
- API: https://api-production-fad32692.up.railway.app/v1/status
- Contract: [`CCSOZ63VLDIUT6UWK6C56V3NXNFDYTF2FMCS6ANAASEAX4BO5BOVRD4Z`](https://stellar.expert/explorer/testnet/contract/CCSOZ63VLDIUT6UWK6C56V3NXNFDYTF2FMCS6ANAASEAX4BO5BOVRD4Z)
- Docs: [architecture](docs/ARCHITECTURE.md), [threat model](docs/THREATS.md), [roadmap](docs/ROADMAP.md), [walkthrough](docs/DEMO.md), and a [docs section in the app](https://skyjar.vercy.fun/docs)
- For coding agents: [AGENTS.md](AGENTS.md)
- Licence: MIT

> Every payment in the live app is a real transaction on Stellar testnet, and every Lightning invoice, channel and receipt
> comes from real Lightning nodes. The money is test money, and the nodes run on a private Bitcoin test chain, so Cash App
> and other real wallets can't pay in yet. Two things are not finished, and the app says so on the screen: airtime
> top-ups are simulated, and cash out is still being built.

---

## Demo video

<p align="center">
  <a href="https://youtu.be/1_e03GDDLyQ"><img src="docs/media/film.jpg" width="100%" alt="Watch the Skyjar demo video on YouTube" /></a>
</p>

**[Watch it on YouTube](https://youtu.be/1_e03GDDLyQ)**. It runs 2 minutes 54 seconds and covers the problem, every screen of the app, and what
happens when a provider cheats. The payments in it are real transactions on Stellar testnet, and most of them are listed
under [Testnet proof](#testnet-proof).

| Time | What it shows |
|---|---|
| [0:00](https://youtu.be/1_e03GDDLyQ?t=0) | The problem: a bridge loses $620 million, and its company needs six days to notice |
| [0:23](https://youtu.be/1_e03GDDLyQ?t=23) | Skyjar in one line |
| [0:33](https://youtu.be/1_e03GDDLyQ?t=33) | The live site and its docs |
| [0:47](https://youtu.be/1_e03GDDLyQ?t=47) | Signing in, 100 test USDC, and the transaction on a Stellar explorer |
| [1:08](https://youtu.be/1_e03GDDLyQ?t=68) | Paying a shop on Lightning from USDC |
| [1:24](https://youtu.be/1_e03GDDLyQ?t=84) | Airtime by phone number, and sending to a Stellar wallet |
| [1:38](https://youtu.be/1_e03GDDLyQ?t=98) | Getting paid in bitcoin, payment links, and the activity list |
| [1:57](https://youtu.be/1_e03GDDLyQ?t=117) | Cash out, which is still being built |
| [2:06](https://youtu.be/1_e03GDDLyQ?t=126) | Why bitcoin, and which way it goes from here |
| [2:20](https://youtu.be/1_e03GDDLyQ?t=140) | A provider that disappears: the money comes back, with its bond |
| [2:29](https://youtu.be/1_e03GDDLyQ?t=149) | A provider that steals: the contract makes it pay back more |
| [2:38](https://youtu.be/1_e03GDDLyQ?t=158) | Checking any payment yourself, the SDK, and a program that pays |

## The problem

Dollars on Stellar are cheap and fast to send, but only to people who are already on Stellar. A shop with a Lightning
till, a friend on Cash App and a web service that charges in sats are all out of reach.

An exchange or a bridge can swap one for the other, but it holds your money while it does. If it fails or is
hacked, your money can be gone, and you find out afterwards.

Skyjar removes that moment. Whoever does the swap never holds your money before they have delivered. A contract on Stellar
holds it, reads the Lightning invoice by itself, and pays out only for the receipt that proves the invoice was paid.

## 60-second tour for judges

No wallet, no faucet and no extension is needed. The test dollars are free.

1. Open **[skyjar.vercy.fun/wallet](https://skyjar.vercy.fun/wallet)**. Sign in with an email, connect a Stellar wallet,
   or let the browser make a wallet. You get 100 test USDC and a Lightning address.
2. Under **See it work**, press **Pay a shop on Lightning**. Your USDC is locked, the shop is paid in bitcoin, and the
   receipt settles it. It takes about ten seconds. Press **On Stellar** to see the transaction on the explorer.
3. Press **Get paid in bitcoin**. The USDC is already in the contract when the QR code appears. Pay it with the test
   wallet, and the dollars are yours.
4. Press **Watch a provider do nothing**. It locks its bond and goes quiet. After 75 seconds your money comes back, with
   0.50 USDC of the provider's own on top.
5. Press **Catch a provider that steals**, then **Make it pay**. Your browser takes the receipt straight to the contract,
   without our server, and you get what you were owed plus a tenth.

No time to sign in? [Check a finished payment](https://skyjar.vercy.fun/verify?q=f4dbad5486b19f9edc8294f93de755d2dc56c6cdcf64560510b4434ca9dc3a90)
in your browser, which asks the contract itself, or go to the [testnet proof](#testnet-proof).

Would you rather run it? This checks every promise with new wallets and real transactions. After the install it takes
under two minutes:

```sh
npm install && npm run e2e -- https://api-production-fad32692.up.railway.app
```

## See it

Every picture below is the live app on Stellar testnet. No mock-ups. You can look up the transactions behind them
under [Testnet proof](#testnet-proof).

<table>
  <tr>
    <td width="50%"><img src="docs/media/wallet.jpg" alt="A new wallet with 100 USDC and a Lightning address" /><br/><sub><b>Your wallet.</b> 100 test USDC, a name that is a Lightning address, and four things to try.</sub></td>
    <td width="50%"><img src="docs/media/pay-paid.jpg" alt="A Lightning payment that took 10.5 seconds, with its receipt" /><br/><sub><b>A shop paid over Lightning.</b> USDC left Stellar, the shop got 4,105 sats, and you hold the receipt.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/receive-invoice.jpg" alt="A Lightning invoice as a QR code, for 5 USDC" /><br/><sub><b>Getting paid.</b> The contract holds the 5 USDC before anyone sees this code.</sub></td>
    <td><img src="docs/media/link-page.jpg" alt="A payment link asking for 25 USDC" /><br/><sub><b>A payment link.</b> Whoever opens it pays from any Lightning wallet, or from Skyjar.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/refund.jpg" alt="2.51 USDC returned after a provider did nothing" /><br/><sub><b>A provider that did nothing.</b> 2.01 came back, and 0.50 of the provider's money came with it.</sub></td>
    <td><img src="docs/media/thief.jpg" alt="3.30 USDC paid out of a cheating provider's deposit" /><br/><sub><b>A provider that stole.</b> It kept 3.00 and had to pay 3.30, out of its deposit.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/activity.jpg" alt="The list of everything that came in and went out" /><br/><sub><b>Activity.</b> Everything in and out, each with its receipt.</sub></td>
    <td><img src="docs/media/verify.jpg" alt="The page that asks the contract about any payment" /><br/><sub><b>Check a payment.</b> The browser asks the contract itself, so it works without our server.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/airtime.jpg" alt="500 naira of airtime bought with USDC" /><br/><sub><b>Airtime by phone number.</b> The locking and the refund are real. The top-up is simulated.</sub></td>
    <td><img src="docs/media/cash-out.jpg" alt="The cash out screen, marked as in the works" /><br/><sub><b>Cash out, in the works.</b> To banks and mobile money through Paycrest. Nothing is paid out yet.</sub></td>
  </tr>
</table>

## What you can do with it

| | Where | How the money is protected |
|---|---|---|
| Pay a Lightning invoice, a Lightning address or a `$cashtag` | `/send` | The contract holds your USDC until it sees the receipt. No receipt before the deadline: you get it back, with the provider's bond on top |
| Get paid from any Lightning wallet | `/receive` | Your USDC is locked in the contract before anyone sees the invoice, and the payer's receipt opens the lock |
| Get paid at a Lightning address, or through a link | `/links`, `/pay/…` | The provider delivers before it takes the Lightning money. If it cheats, its deposit pays you, with a tenth on top |
| Send USDC to any Stellar address, or to a name on Skyjar | `/send` | Straight from wallet to wallet, without a fee |
| Get USDC from any Stellar wallet, and see all that came in and went out | `/activity` | It lands in your own account. Skyjar only notices it and writes it down |
| Buy airtime with a phone number | `/airtime` | The contract holds your USDC and a bond, but has to believe the provider that the top-up was sent. *Top-ups are simulated* |
| Give a program a wallet that pays for web services | [`examples/agent.ts`](examples/agent.ts) | A limit for each payment and for each day, kept by the SDK |
| Pay a list of people | [`examples/payroll.ts`](examples/payroll.ts) | Each payment is one of the above |
| Cash out to a bank or mobile money | `/cash-out` | *In the works, with Paycrest. Nothing is paid out yet* |

## How it works

Every Lightning invoice carries the hash of a secret. Whoever is paid gives out the secret, and that is the payer's
receipt. A Stellar contract can compute the same hash, so a receipt from one network can unlock dollars on the other.

**Money out**

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant Contract as Contract on Stellar
    participant Provider
    participant Shop as Any Lightning wallet
    You->>Contract: USDC for this invoice (one signature)
    Provider->>Contract: a bond, in the same transaction
    Contract->>Contract: reads the invoice: checksum, hash, amount, expiry, signature
    Provider->>Shop: pays the invoice in bitcoin
    Shop-->>Provider: receipt
    Provider->>Contract: shows the receipt
    Contract->>Provider: USDC and the bond
    Note over You,Contract: No receipt before the deadline?<br/>You get the USDC and the bond.
```

**Money in**

```mermaid
sequenceDiagram
    autonumber
    actor Payer as Any Lightning wallet
    participant Provider
    participant Contract as Contract on Stellar
    actor You
    Provider->>Contract: locks USDC for you, under the hash of a secret
    You->>Payer: here is my invoice
    Payer->>Provider: pays it, and the provider's node holds the payment
    Provider->>Contract: shows the secret
    Contract->>You: USDC
    Provider->>Payer: takes the bitcoin, which gives out the receipt
    Note over Payer,You: A provider that skips the last two steps gave the payer<br/>the same secret, and anyone can open your lock with it.
```

- **The contract reads the invoice itself.** It parses the BOLT11 text on chain: checksum, payment hash, amount, expiry and
  the node's signature. Nobody has to be believed about what an invoice says.
- **A receipt is the only key.** `sha256(receipt) == payment hash`, or no money moves to the provider.
- **Doing nothing costs money.** The provider's bond goes in with your USDC. If it goes quiet, you get both.
- **Stealing costs more than it brings in.** For Lightning addresses and links, the invoice signs a promise of who gets
  what. A receipt without a delivery proves theft, and the provider's deposit pays what is missing plus a tenth.
- **You can be offline when you are paid.** The provider makes the secret, so your phone doesn't have to answer.
- **No admin.** The contract has no owner and no upgrade. We can't change the rules under your money.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the rest: every state a payment can be in, who signs what, and what
happens when something crashes halfway.

## How Stellar is used

| Stellar piece | What Skyjar does with it |
|---|---|
| **Soroban contract** | Holds every payment, bond and deposit. Written in Rust, 42 KB of wasm, with no admin and no upgrade. |
| **Host functions `sha256` and `secp256k1_recover`** | Check a Lightning receipt, and work out which Lightning node signed an invoice, inside the contract. |
| **Soroban authorization entries** | You sign one call, with its exact amounts, valid for about three minutes. The provider pays the network fee, so you never need XLM. |
| **Circle's USDC** | The contract uses [Circle's own testnet USDC](https://developers.circle.com/stablecoins/usdc-contract-addresses) through its Stellar Asset Contract. Any Stellar wallet that holds it can pay in and be paid. |
| **Sponsored reserves** | A new wallet opens with a USDC trustline and no XLM of its own. |
| **Stellar's exchange** | The 100 test USDC that new wallets get is bought there with a path payment, because only Circle can issue it. |
| **Channel accounts** | 22 of them send transactions side by side, so payments don't queue behind each other. |
| **Contract events** | Every lock, receipt, refund and claim can be read from outside, without our API. |

You sign in with an email through [Privy](https://www.privy.io), which makes a Stellar wallet for you, or you connect one
of your own through [Stellar Wallets Kit](https://stellarwalletskit.dev).

## Testnet proof

| What | Address |
|---|---|
| The Skyjar contract | [`CCSOZ63VLDIUT6UWK6C56V3NXNFDYTF2FMCS6ANAASEAX4BO5BOVRD4Z`](https://stellar.expert/explorer/testnet/contract/CCSOZ63VLDIUT6UWK6C56V3NXNFDYTF2FMCS6ANAASEAX4BO5BOVRD4Z) |
| USDC, issued by Circle | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |
| The provider, with a deposit of 2,000 USDC | [`GDDQP5FRLKB77NGNM47LLISL4NYRA7JASAVOZYM4E76VDMCBAAZQORC2`](https://stellar.expert/explorer/testnet/account/GDDQP5FRLKB77NGNM47LLISL4NYRA7JASAVOZYM4E76VDMCBAAZQORC2) |

The same addresses are in [`testnet.json`](packages/sdk/deployments/testnet.json), which the app is built from.

Real transactions on the live deployment, made with our own test wallets on 28 December 2026:

| What happened | Transactions |
|---|---|
| **A shop paid over Lightning.** 2.01 USDC and the bond are locked, then the receipt settles it 5 seconds later | [lock](https://stellar.expert/explorer/testnet/tx/2cc03e4fa7761a959cf1c0c53f77a380287b6612abfed1588b4d109da9564334), [settle](https://stellar.expert/explorer/testnet/tx/2f474c01d6ad16f64fe71831a3380427662da160ded68c8cb87542c45e4d4089) |
| **Paid in bitcoin, received in USDC.** 5 USDC is locked first, and the secret opens it | [lock](https://stellar.expert/explorer/testnet/tx/ed3fac45afc7f28df258f75aa242be268d0d493399a58474b7585f395001e332), [claim](https://stellar.expert/explorer/testnet/tx/0909373faa194ecff8acec2eccafc53da285a9250ff2c78124e49f7d7e37301f) |
| **A payment link paid.** 25 USDC delivered before the provider took the bitcoin | [deliver](https://stellar.expert/explorer/testnet/tx/715e11e87803191ce0d6bd2a56d12c57daaf8b7ec654395bb1c08441af9b809c) |
| **A provider that did nothing.** 2.01 USDC goes back to the payer, with the 0.50 bond | [lock](https://stellar.expert/explorer/testnet/tx/23092a09520f81dc55cd8bc617f1dd31ae6bff2de8c5afb61dc071cb17f5f992), [refund](https://stellar.expert/explorer/testnet/tx/5ceeb73e667201eaa3895711ee3116825e943f4fd9e803b5bc5b50d025cb199d) |
| **A provider that stole.** It kept 3.00 USDC, and its deposit paid 3.30 | [claim](https://stellar.expert/explorer/testnet/tx/ed44758a27cc0a99accd7327a4858258284927af51641bb83ce8352a5d02e04d) |
| **Airtime by phone number.** 0.36 USDC is locked and settled on Stellar. Only the top-up itself is simulated | [lock](https://stellar.expert/explorer/testnet/tx/dfe31a4a12f94d8d6a41b69e3340cbcef79d69e6461cff58cfa317bd8f670b3e), [settle](https://stellar.expert/explorer/testnet/tx/69afab5d56f38038d8c6fa29fc6d89fedce5c3fe7ee5358826ebe4ffd63d9c47) |
| **100 test USDC for a new wallet**, bought on Stellar's own exchange | [path payment](https://stellar.expert/explorer/testnet/tx/0ba4842d16e5b6dd8d9772aef8d8256ac51416f54d52069a888e410280e43339) |
| **A program paying for a web service** ([`agent.ts`](examples/agent.ts)), about one cent | [settle](https://stellar.expert/explorer/testnet/tx/f81d97665b5b730bd2df27374371544e17c1698f0be5acaed7d400764f99c07e) |
| **The provider joining.** Its Lightning node signs, and it leaves its deposit | [join](https://stellar.expert/explorer/testnet/tx/dc09e9cefbdb7946b20f15363984ef7dec9bfa943f630f29b2986845076c2192) |

### What has been verified

| Check | Result |
|---|---|
| **The live app, end to end** (`npm run e2e -- https://api-production-fad32692.up.railway.app`) | 14 of 14 stories pass, with new wallets and real transactions: paying, being paid, links, names, deposits, airtime, the refund, both kinds of theft, the agent, and a refused signature. |
| **The contract** (`npm run test:contract`) | 53 tests pass. One makes hundreds of random calls and compares the books after each. |
| **The API and the SDK** (`npm test`) | 129 tests pass, with crashes and lying servers among them. |
| **The Lightning service** (`npm run test:lightning`) | 3 tests pass. |
| **The live contract is the one in this repository** | The code on Stellar has the hash `d3cff8b8…cf2e40`, the same as in [`testnet.json`](packages/sdk/deployments/testnet.json), and GitHub's signed build statement matches it. |
| **All of the tests above that need no network** | Run [on GitHub](https://github.com/martinvibes/skyjar/actions) after every change. |

Check the last but one yourself. The first command takes the code that runs on Stellar, and the second compares it with
what [GitHub built and signed](.github/workflows/contract.yml):

```sh
stellar contract fetch --network testnet --out-file live.wasm \
  --id CCSOZ63VLDIUT6UWK6C56V3NXNFDYTF2FMCS6ANAASEAX4BO5BOVRD4Z
gh attestation verify live.wasm --repo martinvibes/skyjar
```

Measured on the live contract:

| | Time or cost |
|---|---|
| From USDC locked to payment settled, on Stellar | 5 seconds in 13 of 14 payments, 10 in the other |
| From pressing Pay to the receipt, in the app | About 10 seconds |
| Network fee to lock a payment, which includes reading the invoice on chain | 0.03 XLM, paid by the provider |
| Network fee to settle it | 0.01 XLM, paid by the provider |
| Skyjar's fee | 0.5% over Lightning, nothing between Stellar wallets |

## Security model

[docs/THREATS.md](docs/THREATS.md) goes through every attack we thought of and names the test for each. In short:

- **The provider can't take your money.** Your USDC goes to the contract, and only the Lightning receipt releases it.
- **The provider can't freeze your money.** After the deadline anyone can send it back to you, with the bond.
- **Our server can't trick your wallet.** The SDK builds each call from what you were shown and refuses to sign if the
  server's version differs in any way.
- **Our server can disappear.** Refunds and claims need nobody's permission. The website sends them straight to Stellar
  from a throwaway account.
- **A deposit can't be pulled out quickly.** Leaving takes seven days' notice, and the deposit only ever pays people the
  provider cheated.
- **A crash loses nothing.** Every step can run twice. A transaction's hash is saved before it is sent, and looked up
  before it is sent again.
- **We publish our own mistakes.** The same page lists the serious holes we found in our own earlier versions, and what
  still nothing stops.

## Honest limits

- **Unaudited, and on testnet.** The contract can't be changed once people use it, so an audit comes before real money.
- **The Lightning side is a private Bitcoin test chain.** The nodes, channels, invoices and receipts are real, but Cash
  App and other real wallets can't pay in yet. Skyjar reads a real invoice, says so, and refuses before you sign anything.
- **There is one provider, and it is ours.** The contract takes anyone who leaves a deposit, but the app doesn't compare
  several yet.
- **Addresses and links depend on a shared deposit.** A provider ready to lose its good name could keep many payments in
  the same minute. Locked invoices don't have this problem, which is why Receive makes those.
- **Airtime is simulated.** No phone is topped up. A contract can't see a phone, so it has to believe the provider there.
- **Cash out is not built.** The screen shows the plan, and [docs/CASHOUT.md](docs/CASHOUT.md) says what is missing.
- **The look of the website is not new.** It comes from [Pari](https://github.com/martinvibes/pari), an earlier project
  of ours. The screens, the words and everything behind them were made for this hackathon.

## Run it yourself

**The website from source**, on the public backend. Needs Node 22.13 or newer, and no keys or accounts:

```sh
npm install
npm run dev        # http://localhost:3000
```

**Everything on your own machine**, with your own Lightning nodes and your own contract on testnet. Needs only Docker. The
first start compiles a Lightning node, which takes a while:

```sh
docker compose up --build                  # http://localhost:3000
docker compose exec api npm run e2e        # check every promise against your copy
```

With `bitcoind` and Rust installed, `npm run stack` does the same without Docker. [.env.example](.env.example) lists what
can be changed.

**The tests:**

```sh
npm run test:contract     # the contract, needs Rust
npm test                  # the API and the SDK
npm run test:lightning    # the Lightning service, needs Rust
```

## Build on it

The SDK checks everything it is asked to sign. This is a program with 100 test dollars and no bitcoin, buying from a web
service that only takes Lightning. The full version is [`examples/agent.ts`](examples/agent.ts), and
`npx tsx examples/agent.ts` runs it against the live app:

```ts
const skyjar = new Skyjar({ apiUrl, signer });
await skyjar.openWallet();
await skyjar.sandbox.usdc();

const agent = new AgentWallet(skyjar, { each: "0.05", daily: "0.10" });
const answer = await agent.fetch(service);   // 402, pays the invoice, asks again
```

The [API](https://skyjar.vercy.fun/docs/api), the [SDK](https://skyjar.vercy.fun/docs/sdk) and the
[contract](https://skyjar.vercy.fun/docs/contract) are documented in the app.

## Development

| Path | What |
|---|---|
| [`contracts/skyjar`](contracts/skyjar) | The Soroban contract, in Rust. It reads invoices, holds the money and has no admin |
| [`packages/sdk`](packages/sdk) | `@skyjar/sdk`, in TypeScript. The site, the API and the examples use it |
| [`services/api`](services/api) | The provider's server: prices, payments, Lightning addresses |
| [`services/lightning`](services/lightning) | The provider's Lightning node, in Rust on LDK Node |
| [`services/bitcoind`](services/bitcoind) | A private Bitcoin test chain for the nodes to run on |
| [`apps/web`](apps/web) | The website, in Next.js: landing page, app, payment pages, documentation |
| [`scripts`](scripts), [`examples`](examples) | Running it, deploying it, checking it, and two programs built on it |
| [`docs`](docs) | Architecture, threat model, roadmap, and the pictures on this page |

[AGENTS.md](AGENTS.md) has the commands, the rules that have to stay true, and the style, for people and for coding agents.

The website is hosted on [Vercy](https://vercy.fun). The API, the Lightning nodes and the Bitcoin test chain run on Railway.

## What's next

1. **An audit, then real money.**
2. **Other people's Lightning wallets.** The node can already join Mutinynet, a public test network, with a change of
   settings. Bitcoin itself comes after that.
3. **More than one provider**, competing on price.
4. **Cash out** to a bank or mobile money.
5. **Airtime that arrives.**

[docs/ROADMAP.md](docs/ROADMAP.md) also says what we will not add: a token, yield, or accounts that we hold.

## Licence

[MIT](LICENSE), except `apps/web`, which is [Apache-2.0](apps/web/LICENSE) because the design it is based on is.
[apps/web/NOTICE](apps/web/NOTICE) has the details.
