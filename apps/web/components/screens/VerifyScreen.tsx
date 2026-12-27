// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useState } from "react";
import { calls, type LockRecord, type OrderRecord, type PaymentRecord } from "@skyjar/sdk";
import { ActionButton, ActionForm } from "@/components/app/ActionButton";
import { AskForm } from "@/components/app/AskForm";
import { CopyId } from "@/components/app/CopyId";
import { Bill, Empty, Explore, Field, PageHeader, Panel, Tag, type Tone } from "@/components/app/ui";
import type { Action } from "@/lib/action";
import { callForUnpaid, hashOf, lookUp, sendFromAnyone, type Answer } from "@/lib/check";
import { moment, sats, shortAddress, usdcOf } from "@/lib/format";
import { hueOf } from "@/lib/places";
import { DEPLOYMENT, explore } from "@/lib/skyjar";

type EscrowRecord = PaymentRecord | OrderRecord;

export function VerifyScreen({ question }: { question: string }) {
  const [words, setWords] = useState(question);
  const [answer, setAnswer] = useState<Answer | null>(null);

  // A link into this page already asks something.
  useEffect(() => {
    if (question) void lookUp(question).then(setAnswer, () => setAnswer(null));
  }, [question]);

  const ask = async () => setAnswer(await lookUp(words));

  return (
    <div className="space-y-12">
      <PageHeader
        kicker="Trust nobody"
        title="Check a payment"
        hue={hueOf("verify")}
        lede="Your browser reads the contract on Stellar and does the arithmetic itself. It would work just as well if Skyjar's server were gone."
      />

      <Panel title="Look one up" note="Paste a Lightning invoice, its payment hash, or the number of an airtime order.">
        <AskForm label="Ask the contract" variant="ghost" disabled={!words.trim()} ask={ask}>
          <textarea
            aria-label="Invoice, payment hash or order number"
            value={words}
            onChange={(event) => {
              setWords(event.target.value);
              setAnswer(null);
            }}
            rows={4}
            spellCheck={false}
            placeholder="lnbc…"
            className="field break-all font-mono text-sm"
          />
        </AskForm>
      </Panel>

      {answer ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <Found answer={answer} again={ask} />
          <Receipt hash={"hash" in answer ? answer.hash : null} />
        </div>
      ) : null}

      <Unpaid />
    </div>
  );
}

const STANDING: Record<EscrowRecord["state"], { text: string; tone: Tone; means: string }> = {
  open: { text: "Locked", tone: "wait", means: "The dollars and the bond are in the contract. Before the deadline, only proof of payment can take them out." },
  settled: { text: "Paid", tone: "ok", means: "The contract saw proof that the other side was paid, so it paid the provider." },
  cancelled: { text: "Given back", tone: "info", means: "It could not be paid, so the provider gave everything back." },
  refunded: { text: "Refunded", tone: "info", means: "The provider missed the deadline. The payer got the dollars back, and the provider's bond." },
};

const WAITING: Record<LockRecord["state"], { text: string; tone: Tone; means: string }> = {
  open: { text: "Locked", tone: "wait", means: "The dollars are in the contract. Anyone who shows it the payer's receipt sends them to the receiver." },
  claimed: { text: "Received", tone: "ok", means: "Somebody showed the contract the payer's receipt, so the receiver has the dollars." },
  returned: { text: "Taken back", tone: "neutral", means: "Nobody showed a receipt before the deadline, so the dollars went back to the provider." },
};

function Found({ answer, again }: { answer: Answer; again: () => Promise<void> }) {
  const heading = { title: "What the contract says", note: "Read from Stellar just now.", className: "lg:col-span-7" };

  if (answer.kind === "nothing") {
    return (
      <Panel {...heading}>
        <Empty>
          Nothing. It was never locked, delivered or claimed here. A payment between two Skyjar wallets goes straight from one to the other,
          so the contract does not know about it either.
        </Empty>
      </Panel>
    );
  }

  if (answer.kind === "delivery") {
    const { record, provider } = answer;
    return (
      <Panel {...heading} aside={<Tag tone="ok">Delivered</Tag>}>
        <Bill
          rows={[
            { label: "Receiver", value: <Who address={record.receiver} /> },
            { label: "They got", value: `${usdcOf(record.amount)} USDC` },
            { label: "From the provider", value: <Who address={provider} /> },
          ]}
        />
        <p className="text-[15px] leading-relaxed text-smoke">The receiver has the dollars that go with this Lightning payment.</p>
      </Panel>
    );
  }

  if (answer.kind === "lock") {
    const { record, provider, receipt } = answer;
    const { text, tone, means } = WAITING[record.state];
    return (
      <Panel {...heading} aside={<Tag tone={tone}>{text}</Tag>}>
        <Bill
          rows={[
            { label: "Receiver", value: <Who address={record.receiver} /> },
            { label: "Locked for them", value: `${usdcOf(record.amount)} USDC` },
            { label: "By the provider", value: <Who address={provider} /> },
            { label: "Deadline", value: moment(record.deadline) },
            ...receiptRow(receipt),
          ]}
        />
        <p className="text-[15px] leading-relaxed text-smoke">{means}</p>
      </Panel>
    );
  }

  const { record } = answer;
  const { text, tone, means } = STANDING[record.state];
  const late = record.state === "open" && Date.now() / 1000 > record.deadline;
  const carrier = answer.kind === "payment" ? answer.record.provider : answer.record.seller;
  const forWhat =
    answer.kind === "payment" ? { label: "For", value: `${sats(answer.record.msat)} sats on Lightning` } : { label: "For", value: "Airtime" };

  const refund: Action = async (say) => {
    const call =
      answer.kind === "payment" ? calls.refundPayment(DEPLOYMENT, carrier, answer.hash) : calls.refundOrder(DEPLOYMENT, carrier, answer.id);
    const hash = await sendFromAnyone(call, say);
    await again();
    return {
      ok: true,
      message: `The payer has ${usdcOf(record.amount + record.bond)} USDC: everything back, and the bond.`,
      links: [{ label: "Refund", href: explore.tx(hash) }],
    };
  };

  return (
    <Panel {...heading} aside={<Tag tone={tone}>{text}</Tag>}>
      <Bill
        rows={[
          { label: "Payer", value: <Who address={record.payer} /> },
          { label: "Provider", value: <Who address={carrier} /> },
          { label: "Amount", value: `${usdcOf(record.amount)} USDC` },
          { label: "The provider's bond", value: `${usdcOf(record.bond)} USDC` },
          forWhat,
          { label: "Deadline", value: moment(record.deadline) },
          ...(answer.kind === "payment" ? receiptRow(answer.receipt) : []),
        ]}
      />
      <p className="text-[15px] leading-relaxed text-smoke">
        {late ? "The deadline has passed and nobody showed a receipt. Anyone may now have the contract send it all back to the payer. That includes you." : means}
      </p>
      {late ? <ActionButton label="Send it back to the payer" title="Refund a late payment" action={refund} /> : null}
    </Panel>
  );
}

/** The receipt, if the contract has seen it. From then on it is there for everyone. */
function receiptRow(receipt: string | null) {
  return receipt ? [{ label: "Receipt", value: <CopyId id={receipt} /> }] : [];
}

function Who({ address }: { address: string }) {
  return (
    <span className="font-mono text-[13px]">
      <Explore href={explore.account(address)}>{shortAddress(address)}</Explore>
    </span>
  );
}

/** Works a receipt out again: its sha256 has to be the payment hash. */
function Receipt({ hash }: { hash: string | null }) {
  const [receipt, setReceipt] = useState("");
  const opens = hashOf(receipt);
  const verdict = opens === null ? null : opens === hash;
  return (
    <Panel
      title="Check a receipt"
      note="The payer gets it from whoever was paid. Nobody can work one out."
      aside={verdict === null ? null : verdict ? <Tag tone="ok">It fits</Tag> : <Tag tone="stop">Does not fit</Tag>}
      className="lg:col-span-5"
    >
      {hash ? (
        <>
          <Field label="Receipt">
            <input
              value={receipt}
              onChange={(event) => setReceipt(event.target.value)}
              placeholder="64 letters and digits"
              spellCheck={false}
              autoComplete="off"
              className="field font-mono text-sm"
            />
          </Field>
          <Bill
            rows={[
              { label: "Payment hash", value: <CopyId id={hash} /> },
              { label: "sha256 of the receipt", value: opens ? <CopyId id={opens} /> : <span className="text-ash">…</span> },
            ]}
          />
          <p className="text-xs leading-relaxed text-ash">
            {receipt.trim() && opens === null
              ? "A receipt is 64 characters long, from 0 to 9 and a to f."
              : "When the two are the same, the payment was made. The contract does this same check before it pays anyone."}
          </p>
        </>
      ) : (
        <Empty>Airtime has no Lightning receipt. The provider is paid once the top-up has gone out.</Empty>
      )}
    </Panel>
  );
}

/** For real trouble: a receipt for a payment that never reached its receiver. */
function Unpaid() {
  const [invoice, setInvoice] = useState("");
  const [receipt, setReceipt] = useState("");
  const [typedTerms, setTypedTerms] = useState("");

  const claim: Action = async (say) => {
    const bill = invoice.trim().replace(/^lightning:/i, "").toLowerCase();
    say("Reading the invoice.");
    const call = await callForUnpaid(bill, receipt.trim().toLowerCase(), typedTerms.trim());
    const hash = await sendFromAnyone(call, say);
    return {
      ok: true,
      message:
        call.method === "claim_lock"
          ? "The dollars were locked for the receiver, and now they have them."
          : "The provider's deposit paid the receiver everything they were owed, and a tenth on top.",
      links: [{ label: "Claim", href: explore.tx(hash) }],
    };
  };

  return (
    <Panel
      title="Somebody paid, and the dollars never came?"
      note="If a provider took a Lightning payment for a Skyjar wallet and delivered nothing, the contract pays the receiver: out of the lock if there is one, and otherwise out of the provider's deposit. Anyone with the invoice and the receipt can ask for that."
    >
      <ActionForm label="Show it to the contract" title="Claim a payment that never came" variant="ghost" disabled={!invoice.trim() || !receipt.trim()} action={claim} className="space-y-5">
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="The invoice">
            <textarea value={invoice} onChange={(event) => setInvoice(event.target.value)} rows={4} spellCheck={false} placeholder="lnbc…" className="field break-all font-mono text-sm" />
          </Field>
          <Field label="What the provider signed (optional)">
            <textarea
              value={typedTerms}
              onChange={(event) => setTypedTerms(event.target.value)}
              rows={4}
              spellCheck={false}
              placeholder="Filled in from Skyjar's server. If that is gone, paste the LNURL metadata your wallet kept."
              className="field break-all font-mono text-sm"
            />
          </Field>
        </div>
        <Field label="The receipt (preimage)">
          <input value={receipt} onChange={(event) => setReceipt(event.target.value)} spellCheck={false} autoComplete="off" className="field font-mono text-sm" />
        </Field>
      </ActionForm>
    </Panel>
  );
}
