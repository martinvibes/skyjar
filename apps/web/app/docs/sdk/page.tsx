// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import Link from "next/link";
import { Callout, DocsHeader, DocsPager } from "@/components/DocsBlocks";
import { SITE, sourceUrl } from "@/lib/site";

export const metadata: Metadata = { title: "SDK and agents" };

export default function Sdk() {
  return (
    <article>
      <DocsHeader
        kicker="Build with it"
        title="SDK and agents"
        summary="Everything this app does, from TypeScript. One call pays a Lightning invoice from USDC, and a program can have a wallet of its own with a limit."
      />

      <div className="docs-prose mt-8">
        <h2>Set up</h2>
        <p>
          The SDK is <a href={sourceUrl("packages/sdk")}>packages/sdk</a> in the repository. It is not on npm yet, so work inside a clone:
        </p>
        <pre>{`git clone ${SITE.repo}
cd skyjar && npm install`}</pre>

        <h2>Pay</h2>
        <pre>{`import { Keypair } from "@stellar/stellar-sdk";
import { keypairSigner, Skyjar, TESTNET } from "@skyjar/sdk";

const signer = keypairSigner(Keypair.random(), TESTNET.networkPassphrase);
const skyjar = new Skyjar({ apiUrl: "${SITE.url}", signer });

await skyjar.openWallet();     // ready to hold USDC, and costs nothing
await skyjar.sandbox.usdc();   // 100 test USDC

const payment = await skyjar.pay({ to: "shop", usdc: "2" }, { most: "2.05" });
payment.state;                 // "settled"
payment.preimage;              // the receipt`}</pre>
        <p>
          <code>to</code> takes a Lightning invoice, a Lightning address, a Skyjar name or link, a Stellar address, or a phone number with{" "}
          <code>ngn</code>. <code>most</code> is the most it may cost, fee included. If the price is higher, nothing is signed.
        </p>
        <p>
          To show the price first, call <code>prepare</code> and then <code>confirm</code>. To follow a payment on screen, use{" "}
          <code>follow(payment, onChange)</code>.
        </p>

        <h2>Get paid</h2>
        <pre>{`const asked = await skyjar.receive({ usdc: "3", note: "Logo design", locked: true });
asked.invoice;                 // any Lightning wallet can pay this

const paid = await skyjar.follow(asked);
paid.state;                    // "settled": the USDC is in your wallet

await skyjar.signIn();         // for your name, your links and your history
const link = await skyjar.createLink({ title: "Logo design", usdc: "3", once: true });
link.url;                      // a page to send to your customer`}</pre>
        <p>
          With <code>locked</code>, the SDK waits until the contract holds your USDC and checks that before it gives you the invoice. Without it the
          invoice comes at once, and the provider&rsquo;s deposit stands behind it. <Link href="/docs/money-in">Getting paid</Link> compares the two.
        </p>

        <h2>Give a program a wallet</h2>
        <p>
          Many web services for programs take Lightning: they answer <code>402 Payment Required</code> with an invoice, and let you in when you come
          back with its receipt. The protocol is called <a href="https://github.com/lightninglabs/L402">L402</a>. An agent that only has dollars on
          Stellar can use them through <code>AgentWallet</code>:
        </p>
        <pre>{`import { AgentWallet } from "@skyjar/sdk";

const agent = new AgentWallet(skyjar, { each: "0.05", daily: "1" });

const reply = await agent.fetch("${SITE.url}/v1/sandbox/price");
await reply.json();            // it asked for 21 sats, and got them
agent.left;                    // what the agent may still spend today`}</pre>
        <p>
          It keeps the receipt and uses it again for the same address, so it does not pay twice for one pass. The whole program is in{" "}
          <a href={sourceUrl("examples/agent.ts")}>examples/agent.ts</a>, and{" "}
          <a href={sourceUrl("examples/payroll.ts")}>examples/payroll.ts</a> pays a list of people.
        </p>
      </div>

      <div className="mt-6">
        <Callout label="What the limit is for">
          The SDK keeps count inside your program. That stops an agent that was talked into spending too much. It does not stop somebody who has the
          agent&rsquo;s key, so only put in that wallet what you could lose.
        </Callout>
      </div>

      <div className="docs-prose mt-8">
        <h2>Without our server</h2>
        <p>
          <code>skyjar.contract</code> reads the contract straight from Stellar. The calls that anyone may make can be sent the same way, with a
          throwaway account that pays the network fee:
        </p>
        <pre>{`import { calls, Courier } from "@skyjar/sdk";

await skyjar.contract.payment(provider, hash);   // what the contract knows

const courier = await Courier.hire(TESTNET);
// After a missed deadline:
await courier.send(calls.refundPayment(TESTNET, provider, hash));
// After a theft, on a locked invoice:
await courier.send(calls.claimLock(TESTNET, provider, receipt));
// After a theft, on any other:
await courier.send(calls.claimUnpaid(TESTNET, invoice, receipt, terms));`}</pre>

        <h2>Your own way to sign</h2>
        <p>
          A <code>Signer</code> has an address and three functions, for a transaction, for a contract call and for a message.{" "}
          <code>hashSigner</code> makes one from anything that can sign 32 bytes, such as an embedded wallet or a key in a vault.
        </p>
        <p>
          Before it signs, the SDK rebuilds the contract call from the payment you were shown and compares it with what the server sent. If they
          differ in anything, it refuses. It also refuses an invoice that a provider did not sign for you, or that neither a lock nor a deposit covers. The
          contract&rsquo;s address is part of the SDK, so a server can&rsquo;t send you to another one.
        </p>
      </div>

      <div className="mt-10">
        <Callout label="No TypeScript?">
          Everything goes over plain HTTP. See <Link href="/docs/api">the HTTP API</Link>.
        </Callout>
      </div>

      <DocsPager current="/docs/sdk" />
    </article>
  );
}
