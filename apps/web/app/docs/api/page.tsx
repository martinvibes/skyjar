// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import Link from "next/link";
import { Callout, DocsHeader, DocsPager } from "@/components/DocsBlocks";
import { SITE, sourceUrl } from "@/lib/site";
import { API_URL } from "@/lib/skyjar";

export const metadata: Metadata = { title: "HTTP API" };

type Route = [call: string, what: string];

const MONEY: Route[] = [
  ["GET /v1/status", "The network, the contract, the provider's deposit and limits, the rate and the fee"],
  ["GET /v1/recipient?to=", "Who something is, before paying them"],
  ["POST /v1/payments", "Work out a payment, and get what the payer has to sign"],
  ["POST /v1/payments/:id/signature", "Send the signature, and the payment starts"],
  ["GET /v1/payments/:id", "How it is going, with its receipt and its transactions"],
  ["POST /v1/invoices", "A Lightning invoice that pays someone in USDC"],
  ["GET /v1/invoices/:hash", "Whether it was paid"],
  ["GET /v1/links/:id", "What a payment link is for"],
  ["POST /v1/links/:id/invoices", "An invoice to pay that link with"],
];

const PEOPLE: Route[] = [
  ["POST /v1/wallets", "A transaction that gets a new account ready for USDC, with the cost paid for you. Sign it"],
  ["POST /v1/wallets/signed", "Send it back signed"],
  ["POST /v1/session/challenge", "A text to sign, to show that an account is yours"],
  ["POST /v1/session", "Send the signature, and get a token for a week"],
  ["GET /v1/me", "Your address, your name and your Lightning address"],
  ["PUT /v1/me/name", "Choose your name"],
  ["GET /v1/me/activity", "The last 100 payments, in and out, and the USDC that came from outside"],
  ["GET, POST /v1/me/links", "Your payment links, or a new one"],
  ["DELETE /v1/me/links/:id", "Close one"],
];

const LIGHTNING: Route[] = [
  ["GET /.well-known/lnurlp/:name", "What a Lightning address offers. The name can also be a Stellar address or a phone number"],
  ["GET /lnurlp/:name/:ticket?amount=", "An invoice for some amount. The first answer has this address in it"],
  ["GET /lnurlp/verify/:hash", "Whether an invoice was paid, for the payer's wallet"],
];

const SANDBOX: Route[] = [
  ["POST /v1/sandbox/usdc", "100 test USDC"],
  ["POST /v1/sandbox/invoices", "An invoice from the test wallet, to try paying"],
  ["POST /v1/sandbox/payments", "Have the test wallet pay a Skyjar invoice"],
  ["GET /v1/sandbox/payments/:hash", "How that went, with the receipt that any payer gets"],
  ["GET /v1/sandbox/price", "A small web service that wants 21 sats first (L402)"],
];

export default function Api() {
  return (
    <article>
      <DocsHeader
        kicker="Build with it"
        title="HTTP API"
        summary="Plain JSON over HTTP, at the same address as this website. It has no API keys. A payment needs its payer's signature and nothing else."
      />

      <div className="docs-prose mt-8">
        <h2>Try it</h2>
        <pre>{`curl ${SITE.url}/v1/status
curl "${SITE.url}/v1/recipient?to=shop"
curl ${SITE.url}/.well-known/lnurlp/08031234567
curl -i ${SITE.url}/v1/sandbox/price`}</pre>

        <h2>Pay in three calls</h2>
        <pre>{`POST /v1/payments             { "payer": "G…", "to": "lnbcrt…" }
                              → { "payment": { "id", "amount", "fee", "bond", … },
                                  "sign": { "entry", "validUntilLedger" } }

POST /v1/payments/:id/signature { "entry": "<signed>" }
GET  /v1/payments/:id         → { "state": "locked" … "paid" … "settled", "preimage" }`}</pre>
        <p>
          <code>entry</code> is a Soroban authorization for one call to the contract. <strong>Check it before you sign it.</strong> It should be the{" "}
          <code>pay</code> you expect, for this invoice and this amount, on the contract you know. The <Link href="/docs/sdk">SDK</Link> does this for
          you.
        </p>
        <p>
          Give the amount as <code>usdc</code>, <code>sats</code> or, for a phone, <code>ngn</code>. Leave it out if the invoice already says it.
        </p>

        <h2>Get paid in one</h2>
        <pre>{`POST /v1/invoices             { "receiver": "G…", "usdc": "3", "locked": true }
                              → { "invoice": "lnbcrt…", "lock": { "until", "tx" }, … }`}</pre>
        <p>
          The answer comes once the contract holds the USDC. Without <code>locked</code> it comes at once and has <code>terms</code>, which you need to
          take the money from the deposit of a provider that cheats.
        </p>

        <h2>Ask twice, get it once</h2>
        <p>
          When a connection drops, you can&rsquo;t know if your request arrived. Put an <code>Idempotency-Key</code> of your own on a <code>POST</code>{" "}
          that makes something. Send it again with the same key within five minutes, and you get the first reply instead of a second one of whatever it
          made. The SDK does this by itself. A signature needs no key, because a payment that is signed twice is made once.
        </p>
      </div>

      <div className="docs-prose mt-8">
        <h2>Money</h2>
        <Routes list={MONEY} />
        <h2>People</h2>
        <p>
          A token only opens your history, your name and your links. It can&rsquo;t move money. Send it as <code>Authorization: Bearer …</code>
        </p>
        <Routes list={PEOPLE} />
        <h2>Lightning addresses</h2>
        <p>These follow the LNURL standards (LUD-06, 12, 16 and 21), so any wallet that knows Lightning addresses can use them.</p>
        <Routes list={LIGHTNING} />
        <h2>Sandbox</h2>
        <p>Only on test networks.</p>
        <Routes list={SANDBOX} />

        <h2>What to expect</h2>
        <ul>
          <li>
            USDC amounts are text, such as <code>&quot;12.5&quot;</code>, because they can be too exact for a JavaScript number.
          </li>
          <li>
            Times are Unix milliseconds. Only <code>deadline</code> and <code>expiresAt</code> are Unix seconds, as they are on the two networks.
          </li>
          <li>
            A refusal looks like <code>{`{ "error": { "code", "message" } }`}</code>, and the message can be shown to a person.
          </li>
          <li>
            You can start 60 payments and 60 invoices a minute. After that the answer is 429.
            {API_URL && (
              <>
                {" "}
                Programs that call this website share that limit. At <code>{API_URL}</code> you have it to yourself.
              </>
            )}
          </li>
          <li>A payment goes on without you. If your connection drops, ask again for the same payment.</li>
          <li>Any website may call the API from a browser.</li>
        </ul>
      </div>

      <div className="mt-10">
        <Callout label="Exact shapes">
          Every request and answer is written down as a type in{" "}
          <a href={sourceUrl("packages/sdk/src/api.ts")}>packages/sdk/src/api.ts</a>, and both the server and the SDK are checked against it.
        </Callout>
      </div>

      <DocsPager current="/docs/api" />
    </article>
  );
}

function Routes({ list }: { list: Route[] }) {
  return (
    <div className="docs-table-scroll">
      <table>
        <tbody>
          {list.map(([call, what]) => (
            <tr key={call}>
              <td>
                <code>{call}</code>
              </td>
              <td>{what}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
