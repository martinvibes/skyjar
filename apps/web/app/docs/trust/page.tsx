// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import Link from "next/link";
import { Callout, DocsHeader, DocsPager } from "@/components/DocsBlocks";
import { sourceUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Who you have to trust" };

export default function Trust() {
  return (
    <article>
      <DocsHeader
        kicker="How it works"
        title="Who you have to trust"
        summary="Less than usual, but not nobody. This page says what each party could do to you, what stops them, and what nothing stops."
      />

      <div className="docs-prose mt-8">
        <h2>The provider</h2>
        <div className="docs-table-scroll">
          <table>
            <thead>
              <tr>
                <th>It could try to</th>
                <th>What happens</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Take your dollars without paying the invoice</td>
                <td>It can&rsquo;t. Only the receipt of that invoice releases them.</td>
              </tr>
              <tr>
                <td>Lock your dollars and do nothing</td>
                <td>You wait until the deadline, at most 48 hours. Then you get them back, with its bond on top.</td>
              </tr>
              <tr>
                <td>Keep a Lightning payment that was meant for you, on a locked invoice</td>
                <td>The payer&rsquo;s receipt opens the lock, and the USDC in it is yours. Nobody else can empty it before the deadline.</td>
              </tr>
              <tr>
                <td>Keep one from a link, a Lightning address, or an invoice made right away</td>
                <td>
                  The payer&rsquo;s receipt gets you what you were owed and a tenth more, <strong>as long as its deposit lasts</strong>. A provider that
                  robs many people at once can empty the deposit before they do.
                </td>
              </tr>
              <tr>
                <td>Say it sent airtime when it did not</td>
                <td>
                  <strong>Nothing stops this.</strong> No contract can see a phone being topped up. You trust the provider here.
                </td>
              </tr>
              <tr>
                <td>Take its deposit out and leave</td>
                <td>It has to give seven days&rsquo; notice, which everyone can see on Stellar. The app stops relying on that deposit a day before the end.</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h2>Our server</h2>
        <ul>
          <li>
            <strong>It can&rsquo;t move your money.</strong> It prepares what you sign, and the code in your browser refuses to sign anything except the
            payment it showed you, on the contract it was built for. That code comes from this website, so this holds as long as the website is the real
            one. A program can take the same check from <Link href="/docs/sdk">the SDK</Link>.
          </li>
          <li>
            <strong>It can&rsquo;t hold your money back.</strong> Refunds and claims need no permission. <Link href="/verify">Check a payment</Link>{" "}
            reads the contract directly, and sends those calls to Stellar from a throwaway account in your browser.
          </li>
          <li>
            <strong>It could lie about who someone is.</strong> When you pay a name or a link, the server says whose account that is. To rule it out,
            pay an invoice or a Stellar address that you got from the person themselves.
          </li>
          <li>
            <strong>It can&rsquo;t change who an invoice is for.</strong> A provider signs every invoice together with the account that gets the money.
            Your browser has the contract read that signature, or finds the lock on Stellar, before it shows you your invoice, and before it pays one of
            somebody else on Skyjar.
          </li>
          <li>
            <strong>It sets the price.</strong> It takes the middle of three exchanges and adds 0.5%. You see the result before you sign, and exactly
            that much leaves your wallet. The contract does not know what a fair price is, so look at it.
          </li>
          <li>
            <strong>It can be down.</strong> Then no new payments start. The ones that are locked still end, one way or the other.
          </li>
        </ul>

        <h2>The contract</h2>
        <p>
          It has no admin and no upgrade function, so nobody can change the rules, and nobody can fix them either. A mistake in it would mean a new
          contract. It has <a href={sourceUrl("contracts/skyjar/src/test")}>53 tests</a>, one of which makes hundreds of random calls and checks that
          the books still balance. It has not been audited.
        </p>

        <h2>Your key</h2>
        <p>
          Skyjar never sees it. With Privy, Privy keeps the wallet behind your login and you can take the key out. With your own wallet, nothing
          changes. With a key made in the browser, the key is in that browser&rsquo;s storage, so clearing the storage loses the wallet. Copy it out
          from <Link href="/you">You</Link> if you want to keep it.
        </p>

        <h2>What everyone can see</h2>
        <p>
          Stellar is public. Anyone can look up your address, what you hold and what you paid. A payment&rsquo;s invoice is in there too, and an
          invoice can have a note. Your name on Skyjar is public because it leads to your address.
        </p>
      </div>

      <div className="mt-10">
        <Callout label="In more detail">
          <a href={sourceUrl("docs/THREATS.md")}>docs/THREATS.md</a> goes through the attacks one by one, with the test for each, and lists the holes
          we found in our own earlier versions.
        </Callout>
      </div>

      <DocsPager current="/docs/trust" />
    </article>
  );
}
