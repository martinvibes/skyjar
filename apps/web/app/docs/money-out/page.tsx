// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import Link from "next/link";
import { Callout, DocsHeader, DocsPager } from "@/components/DocsBlocks";

export const metadata: Metadata = { title: "Paying on Lightning" };

export default function MoneyOut() {
  return (
    <article>
      <DocsHeader
        kicker="How it works"
        title="Paying on Lightning"
        summary="The contract holds your USDC. The provider pays the invoice first, with its own bitcoin, and the receipt is the only thing that gets it your dollars."
      />

      <div className="docs-prose mt-8">
        <h2>What happens</h2>
        <ol>
          <li>
            <strong>You see the price.</strong> It has the recipient, everything you will pay, the 0.5% fee inside it, and the provider&rsquo;s bond.
          </li>
          <li>
            <strong>You sign once.</strong> The signature covers this invoice, this amount, this bond and this deadline, and nothing else. The provider
            signs the same call. The contract takes your USDC and its bond in one step.
          </li>
          <li>
            <strong>The provider pays the invoice</strong> over Lightning, with its own bitcoin. Until the next step it is out of pocket.
          </li>
          <li>
            <strong>The receipt unlocks the dollars.</strong> Paying gave the provider the invoice&rsquo;s secret. The contract hashes it, compares it
            with the invoice, and pays the provider. The secret stays on Stellar, where anyone can check it.
          </li>
        </ol>

        <h2>When it does not go well</h2>
        <div className="docs-table-scroll">
          <table>
            <thead>
              <tr>
                <th>What went wrong</th>
                <th>What the contract does</th>
                <th>Who can ask it to</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>The recipient&rsquo;s wallet can&rsquo;t be reached</td>
                <td>You get all of your USDC back, usually within seconds. The provider keeps its bond.</td>
                <td>The provider</td>
              </tr>
              <tr>
                <td>The provider disappears or stalls</td>
                <td>After the deadline you get your USDC back and the bond as well.</td>
                <td>Anyone</td>
              </tr>
              <tr>
                <td>The provider paid but shows the receipt late</td>
                <td>The receipt works until somebody has asked for the refund.</td>
                <td>Anyone with the receipt</td>
              </tr>
              <tr>
                <td>One invoice is about to be paid twice</td>
                <td>It refuses the second payment through the same provider while the first is open, and any payment once the receipt is out.</td>
                <td>Nobody has to</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          The deadline is 48 hours, because a Lightning payment can get stuck on its way, and an honest provider needs time to find out how it ended.
          That is also the longest your dollars can be stuck. Stalling earns a provider nothing and costs it the bond.
        </p>

        <h2>Who you can pay</h2>
        <ul>
          <li>A Lightning invoice, in any of the forms that wallets copy it.</li>
          <li>
            A Lightning address such as <code>name@wallet.com</code>, or a Cash App <code>$cashtag</code>, which is a Lightning address too.
          </li>
          <li>
            Someone on Skyjar, by name, link, invoice or Stellar address. Then no provider is needed. The USDC goes straight to them, without a fee.
          </li>
          <li>
            A phone number, which buys <Link href="/airtime">airtime</Link>.
          </li>
        </ul>
        <p>
          This is a test version, so it only pays invoices from its own test network. Wallets with real bitcoin, Cash App among them, are understood
          and then refused, before anything is signed.
        </p>

        <h2>Airtime is a weaker promise</h2>
        <p>
          A top-up leaves no receipt that a contract could check. So the contract holds the dollars and a bond as before, but it takes the
          provider&rsquo;s word that the airtime was sent. If the provider says it failed, you get your dollars back. If the provider says nothing until
          the deadline, you get the bond too. If it lies, the contract can&rsquo;t tell, and that is the difference with Lightning.
        </p>
      </div>

      <div className="mt-10">
        <Callout label="Where to look">
          The calls are <code>pay</code>, <code>claim</code>, <code>cancel_payment</code> and <code>refund_payment</code>, and for airtime{" "}
          <code>order</code>, <code>settle_order</code>, <code>cancel_order</code> and <code>refund_order</code>. See{" "}
          <Link href="/docs/contract">the contract</Link>.
        </Callout>
      </div>

      <DocsPager current="/docs/money-out" />
    </article>
  );
}
