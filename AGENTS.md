# Working on Skyjar

For people and for coding agents. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
first, and [docs/THREATS.md](docs/THREATS.md) before changing anything that
moves money.

## Commands

From the root of the repository, after `npm install`:

| To | Run |
|---|---|
| Open the site, on the public backend | `npm run dev` |
| Run everything on this machine | `docker compose up --build`, or `npm run stack` with bitcoind and Rust |
| Test the contract | `npm run test:contract` |
| Test the SDK and the API | `npm test` |
| Test the Lightning service | `npm run test:lightning` |
| Check types and style | `npm run typecheck` and `npm run lint` |
| Build the site | `npm run build` |
| Check every promise against a running copy | `npm run e2e`, or `npm run e2e -- <address>` |
| Put a new contract on testnet | `npm run deploy:contract` |

`npm run dev` and `npm run build` write to the same folder, so stop one before
starting the other.

## Where things are

```
contracts/skyjar      The contract. lib.rs has every call, bolt11.rs reads
                      invoices, terms.rs reads what a provider promised.
packages/sdk          @skyjar/sdk. The site, the API and the examples use it.
services/api          The provider's server. Money moves in src/flows.
services/lightning    A Lightning node behind a small private API. It runs
                      twice: as the provider's, and as a wallet to test with.
services/bitcoind     A private Bitcoin test chain that makes its own blocks.
apps/web              The site: landing page, app, payment pages and docs.
scripts               stack.ts, deploy-contract.ts and e2e.ts.
examples              Two programs that use the SDK.
.railway              What runs on Railway.
```

## Rules that have to stay true

1. **The contract has no owner.** No admin, no upgrade, no way to move money
   outside its rules.
2. **Deliver first, reveal second.** The secret of a Lightning payment only
   leaves the provider's node after `deliver` is on Stellar. When USDC went
   straight to the receiver instead, there is no such record, and the secret of
   that invoice must never be used. Breaking this lets a payer take an honest
   provider's deposit.
3. **Bonds and deliveries never touch the deposit.** It only pays people a
   provider has cheated.
4. **A wallet signs what the SDK built, not what the API sent.** `signCall`
   compares the two. Do not sign around it.
5. **The API takes signatures, not calls.** It builds every transaction itself
   and throws away one that comes back different.
6. **A step can run twice.** Each step in `services/api/src/flows` does one
   thing, and the server can stop at any moment. Save a transaction's hash
   before sending it, and look it up before sending again.
7. **A Lightning payment that may still arrive is never cancelled** on Stellar.
8. **Money is counted in whole stroops**, as `bigint`. Text like "12.50" only
   exists at the edges.
9. **What is acted out says so**, on the screen and in the docs: test dollars,
   airtime, cash out.
10. **No keys in the repository.** `.env*` is ignored, except `.env.example`.

## Good to know

- `///` comments in the contract end up in its wasm. Changing one changes the
  hash, so the live contract no longer matches the source.
- The same source gives other bytes on another platform. The public contract
  comes from `contracts/Dockerfile`, and so should its successor.
- A Stellar transaction holds one contract call, and an account can have one
  transaction on its way. `stellar/channels.ts` lends accounts out for that.
- `stellar-sdk` throws what an RPC server refuses as a plain object, not as an
  `Error`. Use `stellarServer` from the SDK, which fixes that.
- The site is made for one contract and one API when it is built. Settings that
  change later do nothing until the next build.

## Style

- Plain words, on the screen and in the docs. Write for someone who has never
  heard of Lightning.
- Small files with one job. A comment says why, not what.
- A change to how money moves comes with a test that fails without it.
- Files in `apps/web` start with their SPDX line. That folder is Apache-2.0,
  the rest is MIT.
