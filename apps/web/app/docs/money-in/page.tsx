// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import Link from "next/link";
import { Callout, DocsHeader, DocsPager } from "@/components/DocsBlocks";
import { SITE } from "@/lib/site";
import { DEPLOYMENT } from "@/lib/skyjar";

export const metadata: Metadata = { title: "Getting paid" };

export default function MoneyIn() {
  return (
    <article>
      <DocsHeader
        kicker="How it works"
        title="Getting paid"
        summary="Someone pays you from any Lightning wallet, and USDC arrives in yours. You can be offline. If the provider keeps the money instead, its own signature gets you paid."
      />

      <div className="docs-prose mt-8">
        <h2>Three ways to ask</h2>
        <ul>
          <li>
            <strong>Your Lightning address</strong>, such as <code>ada@{SITE.host}</code>. Put it on your page once. The payer picks the amount.
          </li>
          <li>
            <strong>An invoice</strong> for a set amount, made on <Link href="/receive">Receive</Link>. It lasts 15 minutes.
          </li>
          <li>
            <strong>A payment link</strong>, made on <Link href="/links">Links</Link>. It is a page that anyone can pay on, once or many times.
          </li>
        </ul>

        <h2>What happens</h2>
        <ol>
          <li>
            <strong>The provider signs an invoice</strong> that names you. Inside is the hash of a short text with your Stellar address, the rate, and
            the contract that enforces it.
          </li>
          <li>
            <strong>Someone pays it.</strong> The provider&rsquo;s node holds the payment and does not take it yet. If nothing more happens, the money
            goes back to the payer by itself.
          </li>
          <li>
            <strong>The provider sends you the USDC</strong> through the contract, which writes down that you got it.
          </li>
          <li>
            <strong>Only then does the provider take the Lightning money.</strong> Taking it reveals the invoice&rsquo;s secret, and that is the
            payer&rsquo;s receipt.
          </li>
        </ol>
        <p>
          The order matters. If a payer has a receipt and the contract has no record that you were paid, there is only one way that could have
          happened: the provider took the money and kept it.
        </p>

        <h2>Catching a provider that keeps the money</h2>
        <p>
          Anyone can call <code>claim_unpaid</code> with three things: the invoice, the receipt and the text the invoice was signed for. The contract
          checks that
        </p>
        <ul>
          <li>the receipt opens the invoice,</li>
          <li>the invoice was signed by this provider&rsquo;s node,</li>
          <li>the text is the one it was signed for, and names this contract, and</li>
          <li>you were not already paid in full.</li>
        </ul>
        <p>
          Then it pays you what is missing and a tenth more, out of the provider&rsquo;s deposit. A provider can&rsquo;t take its deposit out without
          seven days&rsquo; notice. You can <Link href="/receive#cheat">try this</Link> with a provider that was told to steal.
        </p>

        <h2>What the text looks like</h2>
        <pre>{`[["text/plain","Pay ada on Skyjar"],
 ["text/identifier","ada@${SITE.host}"],
 ["application/skyjar",
  "v1:${DEPLOYMENT.contract.slice(0, 6)}…:<your address>:<msat per USDC>"]]`}</pre>
        <p>
          It is the standard metadata of a Lightning address, so the payer&rsquo;s wallet checks it against the invoice too. The provider&rsquo;s
          promise has to come last. Text that people typed comes before it, and its quotes are escaped, so nobody can write a promise into a note.
        </p>
      </div>

      <div className="mt-10 space-y-4">
        <Callout label="What this still needs from you">
          The payer has the receipt, not you. If a provider keeps your money, the payer has to give you the receipt from their wallet or show it to the
          contract themselves. And the deposit is shared by everyone the provider owes. The API does not make an invoice for more than the deposit can
          cover, but it does not add up all the invoices that are open at once.
        </Callout>
        <Callout label="A stronger way, not in the app yet">
          The contract can also lock the USDC for a secret that only you know (<code>lock</code> and <code>claim_lock</code>). Then the provider never
          has a chance to keep anything, but you have to be online to be paid. The app does not use it yet.
        </Callout>
      </div>

      <DocsPager current="/docs/money-in" />
    </article>
  );
}
