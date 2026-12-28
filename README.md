# Skyjar

**Pay anyone on Bitcoin's Lightning network from USDC on Stellar, and get paid in USDC from any Lightning wallet.**

Cash App can [send USDC on four blockchains](https://www.theblock.co/news/business/2026-05-27-cash-app-lets-users-send-usdc-stablecoins-on-chains-like-solana-and-ethereum-402784):
Solana, Ethereum, Polygon and Arbitrum. Stellar is not one of them. But Cash App
also pays Lightning invoices, and so do many other wallets. Once Stellar dollars
can reach Lightning, they reach all of those people, and nobody has to add
Stellar first.

An exchange could swap one for the other, but it holds your money while it does.
In Skyjar a contract on Stellar holds it. The contract reads Lightning invoices by
itself, and whoever does the swap is paid only for a receipt that proves the
invoice was paid.

Built for the **Stellar Hacks: Full Orbit** hackathon. It runs on Stellar testnet
with test money and has not been audited.

| | |
|---|---|
| Website | <https://skyjar.vercy.fun>. `npm install && npm run dev` gives you the same site on your own machine, on the public backend |
| API | <https://api-production-fad32692.up.railway.app/v1/status> |
| Contract | [`CCSOZ63VLDIUT6UWK6C56V3NXNFDYTF2FMCS6ANAASEAX4BO5BOVRD4Z`](https://stellar.expert/explorer/testnet/contract/CCSOZ63VLDIUT6UWK6C56V3NXNFDYTF2FMCS6ANAASEAX4BO5BOVRD4Z) |
| USDC | [Circle's own](https://developers.circle.com/stablecoins/usdc-contract-addresses) on Stellar testnet. Any wallet that holds it can pay into Skyjar and be paid from it, and [Circle's faucet](https://faucet.circle.com) gives it away |
| Documentation | On the website under `/docs`, and [docs/](docs) for the technical side |

## What you can do with it

Everyone who signs in gets a Stellar wallet, a name and a Lightning address. Test
dollars are free, and a test wallet stands in for the rest of the Lightning
network, so one person can try all of this.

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

Two buttons are there to doubt us with. One makes the provider lock its bond and
do nothing, and you watch the refund arrive with the bond. The other makes it keep
a payment that was meant for you, and your browser takes the money out of its
deposit without asking our server.

## How it works

Every Lightning invoice carries the hash of a secret. Whoever is paid gives out
the secret, and that is the payer's receipt. A Stellar contract can compute the
same hash, so a receipt from one network can unlock dollars on the other.

**Money out**

```mermaid
sequenceDiagram
    participant You
    participant Contract as Contract on Stellar
    participant Provider
    participant Shop as Any Lightning wallet
    You->>Contract: USDC for this invoice (one signature)
    Provider->>Contract: a bond
    Provider->>Shop: pays the invoice in bitcoin
    Shop-->>Provider: receipt
    Provider->>Contract: shows the receipt
    Contract->>Provider: USDC and the bond
    Note over You,Contract: No receipt before the deadline?<br/>You get the USDC and the bond.
```

**Money in**

```mermaid
sequenceDiagram
    participant Payer as Any Lightning wallet
    participant Provider
    participant Contract as Contract on Stellar
    participant You
    Provider->>Contract: locks USDC for you, under the hash of a secret
    You->>Payer: here is my invoice
    Payer->>Provider: pays it, and the provider's node holds the payment
    Provider->>Contract: shows the secret
    Contract->>You: USDC
    Provider->>Payer: takes the bitcoin, which gives out the receipt
    Note over Payer,You: A provider that skips the last two steps gave the payer<br/>the same secret, and anyone can open your lock with it.
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the rest: links and Lightning
addresses, who signs what, and what happens when something crashes halfway.

## Run it

**The website from source**, on the public backend. Needs Node 22.13 or newer:

```bash
npm install
npm run dev        # http://localhost:3000
```

**Everything on your own machine**, with your own test key, your own Lightning
nodes and your own contract on testnet. Needs only Docker. The first start
compiles a Lightning node, which takes a while:

```bash
docker compose up --build        # http://localhost:3000
```

With `bitcoind` and Rust installed, `npm run stack` does the same without Docker.
No keys or accounts are needed for any of these. [.env.example](.env.example)
lists what can be changed.

## Check it

| What | How |
|---|---|
| The contract: 53 tests, one of which makes hundreds of random calls and compares the books after each | `npm run test:contract` |
| The API and the SDK: 129 tests, with crashes and lying servers among them | `npm test` |
| The Lightning service | `npm run test:lightning` |
| Every promise in the table above, with real transactions and new wallets | `npm run e2e -- https://api-production-fad32692.up.railway.app` |
| That the contract on testnet is the one in this repository | See below |

In your own Docker copy, the promises are checked with
`docker compose exec api npm run e2e`. All the tests that need no network also run
[on GitHub](https://github.com/martinvibes/skyjar/actions) after every change.

GitHub also [builds the contract](.github/workflows/contract.yml) and signs a
statement that ties the result to this repository. This takes the code that runs on
Stellar and checks it against that statement:

```bash
stellar contract fetch --network testnet --out-file live.wasm \
  --id CCSOZ63VLDIUT6UWK6C56V3NXNFDYTF2FMCS6ANAASEAX4BO5BOVRD4Z
gh attestation verify live.wasm --repo martinvibes/skyjar
```

To build it yourself instead, use [the container](contracts/Dockerfile) and compare the
hash with the one in [testnet.json](packages/sdk/deployments/testnet.json).

[docs/THREATS.md](docs/THREATS.md) goes through the attacks we thought of, with the
test for each. It also lists the ones that nothing stops, and the serious holes we
found in our own earlier versions.

## What is in here

| Folder | What it is |
|---|---|
| [`contracts/skyjar`](contracts/skyjar) | The Soroban contract, in Rust. It reads invoices, holds the money and has no admin |
| [`packages/sdk`](packages/sdk) | `@skyjar/sdk`: checks everything it is asked to sign. The site, the API and the examples use it |
| [`services/api`](services/api) | The provider's server: prices, payments, Lightning addresses |
| [`services/lightning`](services/lightning) | The provider's Lightning node, in Rust on LDK Node |
| [`services/bitcoind`](services/bitcoind) | A private Bitcoin test chain for the nodes to run on |
| [`apps/web`](apps/web) | The website: landing page, app, payment pages, documentation |
| [`scripts`](scripts), [`examples`](examples) | Running it, deploying it, checking it, and two programs built on it |

## What is real and what is not

- **Real:** the contract and every transaction on Stellar testnet, the Lightning
  nodes, channels, invoices and receipts, and the prices.
- **Test money:** the USDC is Circle's, but from Stellar's test network, where it is
  worth nothing. The Lightning nodes run on a private Bitcoin test chain. So Skyjar
  understands an invoice from Cash App or another real wallet, and then refuses it
  before anything is signed.
- **Simulated:** no phone is topped up.
- **Not built yet:** cash out, choosing between several providers, and real money,
  which would need an audit first. See [docs/ROADMAP.md](docs/ROADMAP.md).
- **Not made for this hackathon:** the look of the website. It comes from
  [Pari](https://github.com/martinvibes/pari), an earlier project of ours. The
  screens, the words and everything behind them are new.

## Licence

[MIT](LICENSE), except `apps/web`, which is [Apache-2.0](apps/web/LICENSE) because
the design it is based on is. [apps/web/NOTICE](apps/web/NOTICE) has the details.
