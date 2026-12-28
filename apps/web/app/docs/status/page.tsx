// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import Link from "next/link";
import { Callout, DocsHeader, DocsPager } from "@/components/DocsBlocks";
import { PRIVY_APP_ID, SITE, sourceUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Live, simulated, planned" };

export default function StatusPage() {
  return (
    <article>
      <DocsHeader
        kicker="Status"
        title="Live, simulated, planned"
        summary="What really happens when you press a button here, what is only acted out, and what does not exist yet."
      />

      <div className="docs-prose mt-8">
        <h2>Live, on test networks</h2>
        <ul>
          <li>The contract, on Stellar testnet. Everything the app says it did has a transaction you can open.</li>
          <li>
            Paying Lightning invoices and addresses from USDC, the refund when that fails, and the bond when the provider goes quiet.
          </li>
          <li>Being paid in USDC through an invoice, a payment link or your own Lightning address.</li>
          <li>Invoices whose USDC is locked in the contract for you before anyone pays.</li>
          <li>
            Taking a cheating provider&rsquo;s deposit. The theft is staged, and the claim is real: the contract has no idea that it is a
            demonstration.
          </li>
          <li>USDC to and from any Stellar wallet, without a fee.</li>
          <li>An account for everyone who signs in, with a name, links and history.</li>
          <li>The SDK, the API, and wallets for programs that pay for web services.</li>
          <li>The prices of bitcoin and the naira, which come from public sources.</li>
        </ul>

        <h2>Simulated</h2>
        <ul>
          <li>
            <strong>The dollars.</strong> They are <a href={SITE.faucet}>Circle&rsquo;s test USDC</a>, the same that every other app on Stellar testnet
            uses. They are worth nothing. Skyjar buys yours on Stellar&rsquo;s own exchange, with test XLM that is free.
          </li>
          <li>
            <strong>The Lightning network.</strong> The nodes, channels, invoices and receipts are real software doing real work. But the Bitcoin
            chain under them can be a private test chain with coins that are worth nothing. The <Link href="/provider">Provider</Link> screen says which
            chain is in use. On a private one you can&rsquo;t pay invoices from outside, so there is a test wallet to pay and be paid by.
          </li>
          <li>
            <strong>The top-ups.</strong> The USDC moves through the contract as it would for real, and then no phone is topped up.
          </li>
        </ul>

        <h2>Planned</h2>
        <ul>
          {PRIVY_APP_ID === null && (
            <li>
              <strong>Signing in with an email</strong>, through Privy. The code is there, but this copy of the website has no Privy app yet. Until
              then you connect a Stellar wallet, or use a key made in your browser.
            </li>
          )}
          <li>
            <strong>Cash out to a bank or mobile money</strong>, through Paycrest. Paycrest does not take USDC on Stellar yet, so a provider would hold
            dollars on a network it works with. <Link href="/cash-out">Cash out</Link> shows how that will go. No code pays out today.
          </li>
          <li>
            <strong>More than one provider.</strong> The contract takes any number. The app and the API only know one.
          </li>
          <li>
            <strong>Real money</strong>, after an audit.
          </li>
        </ul>
      </div>

      <div className="mt-10 space-y-4">
        <Callout label="Not audited" signal>
          Don&rsquo;t put real money behind this code. We found and fixed serious mistakes in our own earlier versions of the contract, and wrote down what
          they were in <a href={sourceUrl("docs/THREATS.md")}>docs/THREATS.md</a>.
        </Callout>
        <Callout label="Where this design comes from">
          The look of this website comes from <a href="https://github.com/martinvibes/pari">Pari</a>, an earlier project of ours, and was not made for
          this hackathon. <a href={sourceUrl("apps/web/NOTICE")}>apps/web/NOTICE</a> has the details. Everything behind it is new.
        </Callout>
      </div>

      <DocsPager current="/docs/status" />
    </article>
  );
}
