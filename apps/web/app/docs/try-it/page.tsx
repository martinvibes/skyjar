// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import Link from "next/link";
import { Callout, DocsHeader, DocsPager } from "@/components/DocsBlocks";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Try it in five minutes" };

export default function TryIt() {
  return (
    <article>
      <DocsHeader
        kicker="Start here"
        title="Try it in five minutes"
        summary="You need nothing: no wallet, no coins, no Lightning app. Signing in gives you a wallet, and test dollars are free."
      />

      <div className="docs-prose mt-8">
        <h2>1. Get a wallet</h2>
        <p>
          Open the <Link href="/wallet">Wallet</Link> and press <strong>Sign in</strong>. You get a Stellar account of your own with 100 test dollars in
          it, and a Lightning address such as <code>ada@{SITE.host}</code>. <strong>Test dollars</strong> gets you more.
        </p>
        <p>
          They are Circle&rsquo;s own test USDC, so any wallet on Stellar testnet can send you some and take some from you. To see that, open{" "}
          <Link href="/receive">Receive</Link>, copy your address <strong>On Stellar</strong>, and have <a href={SITE.faucet}>Circle&rsquo;s faucet</a>{" "}
          pay it. <Link href="/activity">Activity</Link> lists it a few seconds later, next to everything else that came in and went out.
        </p>

        <h2>2. Pay a Lightning invoice</h2>
        <p>
          Open <Link href="/send?to=shop&amount=2">Send</Link>. It is filled in to pay <code>shop</code>, a Lightning wallet we run so that you have
          someone to pay. Press <strong>See the price</strong>, then pay. The contract locks your dollars, the provider pays the invoice, and the
          receipt it gets for that unlocks the dollars. When it is done you can open the transactions on Stellar.
        </p>
        <p>
          You can also paste an invoice of your own, but only from the same Lightning network as the provider. The{" "}
          <Link href="/provider">Provider</Link> screen says which one that is.
        </p>

        <h2>3. Watch a provider disappear</h2>
        <p>
          Open <Link href="/send?to=shop&amount=5&drill=1">the drill</Link>. It is the same payment, except that the provider locks its bond and then
          does nothing. After 75 seconds the contract gives you your dollars back, and the bond on top. That call needs nobody&rsquo;s permission, so
          you can also make it yourself from <Link href="/verify">Check a payment</Link>.
        </p>

        <h2>4. Get paid</h2>
        <p>
          Open <Link href="/receive">Receive</Link> and press <strong>Ask for an amount</strong>. The provider locks your dollars in the contract
          before anyone has paid. Then press <strong>Pay it with the test wallet</strong>. The dollars are in your wallet a few seconds later. <Link href="/links">Links</Link> does the same with a page you can send to somebody.
        </p>

        <h2>5. Catch a provider that cheats</h2>
        <p>
          On <Link href="/receive#cheat">Receive</Link>, let the provider keep a payment. The Lightning money is gone and nothing reaches you. Then
          press <strong>Make it pay</strong>. Your browser shows the contract the signed invoice and the payer&rsquo;s receipt, without going through
          our server. The contract pays you what you were owed and a tenth more, from the provider&rsquo;s deposit.
        </p>

        <h2>6. Top up a phone</h2>
        <p>
          <Link href="/airtime">Airtime</Link> takes any Nigerian number. The dollars really move on testnet, and the top-up itself is simulated. A
          number that ends in <code>0000</code> fails on purpose, so that you can see the refund.
        </p>
      </div>

      <div className="mt-10">
        <Callout label="From a terminal">
          <p>
            Two programs in the repository do the same without a browser. The first one pays for a web service by itself, up to a limit. The second one
            pays a list of people.
          </p>
          <p className="mt-2">
            <code>npx tsx examples/agent.ts {SITE.url}</code>
            <br />
            <code>SKYJAR_API_URL={SITE.url} npx tsx examples/payroll.ts shop=2.50</code>
          </p>
        </Callout>
      </div>

      <DocsPager current="/docs/try-it" />
    </article>
  );
}
