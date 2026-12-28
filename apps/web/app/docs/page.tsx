// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import Link from "next/link";
import { Callout, DocsHeader, DocsPager } from "@/components/DocsBlocks";
import { sourceUrl } from "@/lib/site";
import { DEPLOYMENT, explore } from "@/lib/skyjar";

export const metadata: Metadata = { title: "What Skyjar is" };

export default function WhatSkyjarIs() {
  return (
    <article>
      <DocsHeader
        kicker="Start here"
        title="What Skyjar is"
        summary="Skyjar joins USDC on Stellar to Bitcoin's Lightning network. You keep dollars, you can pay anything with a Lightning invoice, and any Lightning wallet can pay you."
      />

      <div className="docs-prose mt-8">
        <p>
          Cash App can{" "}
          <a href="https://www.theblock.co/news/business/2026-05-27-cash-app-lets-users-send-usdc-stablecoins-on-chains-like-solana-and-ethereum-402784">
            send USDC on four blockchains
          </a>
          : Solana, Ethereum, Polygon and Arbitrum. Stellar is not one of them. But Cash App also pays Lightning invoices, and so do many other
          wallets. Once Stellar dollars can reach Lightning, they reach all of those people, and nobody has to add Stellar first.
        </p>
        <p>
          An exchange could swap one for the other, but it holds your money while it does. In Skyjar a contract on Stellar holds it. Whoever does the
          swap, called the <strong>provider</strong>, is paid only when it shows proof that it paid.
        </p>

        <h2>Why a contract can check a Lightning payment</h2>
        <p>
          Every Lightning invoice carries the hash of a secret. Whoever gets paid gives out the secret, and that is the payer&rsquo;s receipt.
          Stellar&rsquo;s contracts can compute the same hash, so the receipt from one network unlocks the dollars on the other. The contract also
          reads the invoice itself and checks which Lightning node signed it.
        </p>

        <h2>The parts</h2>
        <div className="docs-table-scroll">
          <table>
            <thead>
              <tr>
                <th>Part</th>
                <th>What it does</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <Link href="/docs/contract">The contract</Link>
                </td>
                <td>
                  Holds the money and the rules. No admin, no upgrades. It runs on Stellar testnet as{" "}
                  <a href={explore.contract(DEPLOYMENT.contract)}>
                    <code>{DEPLOYMENT.contract.slice(0, 8)}…</code>
                  </a>
                  .
                </td>
              </tr>
              <tr>
                <td>The provider</td>
                <td>
                  Has USDC on Stellar and bitcoin on Lightning, and swaps one for the other. It leaves a deposit in the contract that pays you if it
                  cheats.
                </td>
              </tr>
              <tr>
                <td>
                  <Link href="/docs/api">The API</Link>
                </td>
                <td>Works out prices, prepares what you sign, and answers for Lightning addresses. It never has your key.</td>
              </tr>
              <tr>
                <td>
                  <Link href="/docs/sdk">The SDK</Link>
                </td>
                <td>Checks everything the API asks you to sign. This app runs on it, and so can yours, or an agent.</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h2>One payment, start to finish</h2>
        <pre>{`you                    the contract               the provider         Lightning
 │ sign once               │                          │                   │
 ├────────────────────────▶│ holds your USDC          │                   │
 │                         │ and the provider's bond ◀┤                   │
 │                         │                          ├── pays invoice ──▶│
 │                         │                          │◀──── receipt ─────┤
 │                         │◀──── shows receipt ──────┤                   │
 │                         ├──── USDC and bond ──────▶│                   │
 │                         │                          │                   │
 │   no receipt before the deadline?                  │                   │
 │◀─ USDC and the bond ────┤                          │                   │`}</pre>
        <p>
          <Link href="/docs/money-out">Paying on Lightning</Link> and <Link href="/docs/money-in">Getting paid</Link> go through both directions,
          with what happens when something goes wrong.
        </p>
      </div>

      <div className="mt-10 space-y-4">
        <Callout label="Test money only · not audited" signal>
          Skyjar was built for the Stellar Hacks: Full Orbit hackathon. It runs on Stellar testnet with Circle&rsquo;s test USDC, and nobody
          outside the project has audited it. <Link href="/docs/status">Live, simulated, planned</Link> says exactly what is real and what is not.
        </Callout>
        <Callout label="The code">
          All of it is open: <a href={sourceUrl("contracts/skyjar")}>the contract</a>, <a href={sourceUrl("services/lightning")}>the Lightning node</a>
          , <a href={sourceUrl("services/api")}>the API</a>, <a href={sourceUrl("packages/sdk")}>the SDK</a> and{" "}
          <a href={sourceUrl("apps/web")}>this website</a>.
        </Callout>
      </div>

      <DocsPager current="/docs" />
    </article>
  );
}
