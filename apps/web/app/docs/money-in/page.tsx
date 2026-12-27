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
        summary="Someone pays you from any Lightning wallet, and USDC arrives in yours. You can be offline. If the provider keeps the money instead, the payer's receipt gets you paid."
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

        <h2>Locked first</h2>
        <p>This is how an invoice from Receive works, unless you choose otherwise.</p>
        <ol>
          <li>
            <strong>The provider locks your USDC</strong> in the contract. The lock opens with the invoice&rsquo;s secret, and it opens for you only.
            Your browser looks at the lock on Stellar before it shows you the invoice.
          </li>
          <li>
            <strong>Someone pays the invoice.</strong> The provider&rsquo;s node holds the payment and does not take it yet.
          </li>
          <li>
            <strong>The provider shows the contract the secret</strong>, and the contract pays you. Then the provider takes the Lightning money, and the
            payer gets the same secret as a receipt.
          </li>
        </ol>
        <p>
          The provider can&rsquo;t take the Lightning money without giving out the secret, and whoever has the secret can open the lock. If nobody pays,
          the USDC goes back to the provider after about two hours.
        </p>

        <h2>Right away</h2>
        <p>
          A lock takes a few seconds and ties up the provider&rsquo;s money. A Lightning address has to answer at once, whoever asks, so addresses, links
          and invoices that you want right away work like this:
        </p>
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
          Then it pays you what is missing and a tenth more, out of the provider&rsquo;s deposit. You can{" "}
          <Link href="/receive#cheat">try this</Link> with a provider that was told to steal.
        </p>
        <p>
          For a locked invoice it is simpler: anyone calls <code>claim_lock</code> with the receipt, and the lock pays you.{" "}
          <Link href="/verify">Check a payment</Link> finds out which of the two calls is needed.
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
          contract themselves. A lock has to be opened before its deadline, which the invoice screen shows.
        </Callout>
        <Callout label="Why locked is the stronger one">
          Everyone the provider owes shares one deposit. The API does not make an invoice for more than the deposit can cover, but it does not add up all
          the invoices that are open at once. And a provider that is ready to lose its good name could steal from many people in the same minute, claim
          its own deposit through an account it also owns, and leave the others with nothing. A lock belongs to you alone, so use one for any amount that
          would hurt to lose.
        </Callout>
      </div>

      <DocsPager current="/docs/money-in" />
    </article>
  );
}
