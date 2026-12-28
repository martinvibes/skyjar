// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import Link from "next/link";
import { Callout, DocsHeader, DocsPager } from "@/components/DocsBlocks";
import { sourceUrl } from "@/lib/site";
import { DEPLOYMENT, explore } from "@/lib/skyjar";

export const metadata: Metadata = { title: "The contract" };

type Method = [name: string, signedBy: string, what: string];

const OUT: Method[] = [
  ["pay", "Payer and provider", "Hold the payer's USDC and the provider's bond for one invoice"],
  ["claim", "Nobody", "Show the receipt: the provider gets the USDC and its bond"],
  ["cancel_payment", "Provider", "Give up: the payer gets the USDC back at once"],
  ["refund_payment", "Nobody", "After the deadline: the payer gets the USDC and the bond"],
];

const IN: Method[] = [
  ["deliver", "Provider", "Pay a receiver, and write it down"],
  ["claim_unpaid", "Nobody", "Show that a provider kept a payment: its deposit pays, with a tenth on top"],
  ["lock", "Funder", "Hold USDC for one receiver until somebody shows a secret"],
  ["claim_lock", "Nobody", "Show the secret before the deadline: the receiver is paid"],
  ["return_lock", "Nobody", "After the deadline: the funder gets it back"],
];

const ORDERS: Method[] = [
  ["order", "Payer and seller", "Hold USDC and a bond for something the contract can't see"],
  ["settle_order", "Seller", "The seller says it delivered, and is paid"],
  ["cancel_order", "Seller", "Give up: the payer gets the USDC back at once"],
  ["refund_order", "Nobody", "After the deadline: the payer gets the USDC and the bond"],
];

const PROVIDERS: Method[] = [
  ["join", "Provider", "Leave a deposit, and prove which Lightning node is yours"],
  ["top_up", "Provider", "Add to the deposit, and take back a notice"],
  ["leave", "Provider", "Give seven days' notice"],
  ["withdraw", "Provider", "Take the deposit after the notice"],
  ["collect", "Nobody", "Send an account the USDC that could not reach it before"],
];

export default function ContractPage() {
  return (
    <article>
      <DocsHeader
        kicker="Build with it"
        title="The contract"
        summary="One Soroban contract holds the money and the rules. It reads Lightning invoices by itself. It has no admin, and nobody can upgrade it."
      />

      <div className="docs-prose mt-8">
        <h2>Where it is</h2>
        <div className="docs-table-scroll">
          <table>
            <tbody>
              <tr>
                <td>Contract</td>
                <td>
                  <a href={explore.contract(DEPLOYMENT.contract)}>
                    <code className="break-all">{DEPLOYMENT.contract}</code>
                  </a>
                </td>
              </tr>
              <tr>
                <td>Circle&rsquo;s test USDC</td>
                <td>
                  <a href={explore.contract(DEPLOYMENT.token)}>
                    <code className="break-all">{DEPLOYMENT.token}</code>
                  </a>
                </td>
              </tr>
              <tr>
                <td>Network</td>
                <td>Stellar {DEPLOYMENT.network}</td>
              </tr>
              <tr>
                <td>Source</td>
                <td>
                  <a href={sourceUrl("contracts/skyjar/src")}>contracts/skyjar/src</a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>To check that the code on GitHub is the code that runs, build it with Docker and compare the two hashes:</p>
        <pre>{`docker build --output contracts/target/official contracts
stellar contract fetch --network testnet --out-file live.wasm \\
  --id ${DEPLOYMENT.contract}
shasum -a 256 live.wasm contracts/target/official/skyjar.wasm`}</pre>
        <p>
          The container has fixed versions of Rust and the Stellar CLI. A build outside of it does the same thing, but the compiler can put the functions
          in another order on another kind of computer, and then the hashes differ. GitHub builds the contract too, and signs what came out, so without
          building anything you can run <code>gh attestation verify live.wasm --repo martinvibes/skyjar</code>.
        </p>

        <h2>Money out</h2>
        <p>&ldquo;Nobody&rdquo; means that anyone can send the call, because the proof in it is enough.</p>
        <Methods list={OUT} />

        <h2>Money in</h2>
        <Methods list={IN} />

        <h2>Orders</h2>
        <p>
          For things like <Link href="/airtime">airtime</Link>, where delivery leaves no proof. The seller&rsquo;s word is enough to be paid here, so
          this protects against a seller that goes quiet, and not against one that lies.
        </p>
        <Methods list={ORDERS} />

        <h2>Providers</h2>
        <Methods list={PROVIDERS} />

        <h2>Reading invoices</h2>
        <p>
          The contract takes the whole invoice as text. It checks the checksum, finds the payment hash, the amount, the expiry and the description
          hash, and recovers from the signature which node made it. An invoice that could be read in two ways is refused. This costs more than being
          told the payment hash, and it means that nobody has to be believed about what an invoice says. <code>parse_invoice</code> does this for any
          invoice, for free, as a read.
        </p>

        <h2>Numbers</h2>
        <ul>
          <li>A deadline is between 60 seconds and 30 days away. This app uses 48 hours, and 75 seconds for the drill.</li>
          <li>A provider that keeps a payment owes a tenth more than it kept.</li>
          <li>Notice before a deposit can be taken out: seven days.</li>
          <li>
            <code>owed = msat × 10,000,000 ÷ msat per USDC</code>, rounded down, in units of 0.0000001 USDC.
          </li>
          <li>Records stay readable for at least 30 days after they last changed.</li>
        </ul>

        <h2 id="join">How to join as a provider</h2>
        <p>
          The contract takes anyone. You need a Lightning node with open channels, USDC to pay people with, and a deposit. The two programs that this
          provider runs are in the repository: <a href={sourceUrl("services/lightning")}>services/lightning</a> is the node, and{" "}
          <a href={sourceUrl("services/api")}>services/api</a> moves the money. When the API starts with your key, it has your node sign your Stellar
          address, so that nobody can sign up with a node that isn&rsquo;t theirs, and calls <code>join</code>.
        </p>
      </div>

      <div className="mt-10">
        <Callout label="One provider today">
          This website and its API only use their own provider. Letting people choose between several is planned. See{" "}
          <Link href="/docs/status">Live, simulated, planned</Link>.
        </Callout>
      </div>

      <DocsPager current="/docs/contract" />
    </article>
  );
}

function Methods({ list }: { list: Method[] }) {
  return (
    <div className="docs-table-scroll">
      <table>
        <thead>
          <tr>
            <th>Call</th>
            <th>Who signs</th>
            <th>What it does</th>
          </tr>
        </thead>
        <tbody>
          {list.map(([name, signedBy, what]) => (
            <tr key={name}>
              <td>
                <code>{name}</code>
              </td>
              <td>{signedBy}</td>
              <td>{what}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
