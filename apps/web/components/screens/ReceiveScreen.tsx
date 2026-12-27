// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useState } from "react";
import { isFinal } from "@skyjar/sdk";
import { AskForm } from "@/components/app/AskForm";
import { CopyButton } from "@/components/app/CopyId";
import { Qr } from "@/components/app/Qr";
import { Field, PageHeader, Panel, Tag } from "@/components/app/ui";
import { CheatDrill } from "@/components/payment/CheatDrill";
import { History, useActivity } from "@/components/payment/History";
import { InvoiceCard } from "@/components/payment/InvoiceCard";
import { useInvoice } from "@/components/payment/useInvoice";
import { Members } from "@/components/session/Members";
import { NameForm } from "@/components/session/NameForm";
import { useSession, type Member } from "@/components/session/SessionProvider";
import { addressCode } from "@/lib/lnurl";
import { hueOf } from "@/lib/places";
import { useStatus } from "@/lib/useStatus";
import { wordFor } from "@/lib/words";

export function ReceiveScreen() {
  return (
    <div className="space-y-12">
      <PageHeader
        kicker="Money in"
        title="Receive"
        hue={hueOf("receive")}
        lede="Anyone with a Lightning wallet can pay you. They send bitcoin, you get dollars, and you do not have to be online."
      />
      <Members>{(member) => <Desk member={member} />}</Members>
    </div>
  );
}

function Desk({ member }: { member: Member }) {
  const activity = useActivity(member);
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-12">
        <Address member={member} />
        <Ask member={member} onPaid={() => void activity.reload()} />
      </div>
      <CheatDrill member={member} onDone={() => void activity.reload()} />
      <History
        title="Received"
        activity={activity}
        address={member.account.address}
        keep={(record) => record.type === "incoming" || record.payer !== member.account.address}
        empty="Nothing received yet."
      />
    </>
  );
}

function Address({ member }: { member: Member }) {
  const { lightningAddress } = member.account;
  return (
    <Panel title="Your Lightning address" note="Works like an email address, for any amount, as often as people like." className="lg:col-span-5">
      <div className="panel-subtle flex items-center justify-between gap-4 px-4 py-3">
        <span className="min-w-0 break-all font-mono text-[15px] text-paper">{lightningAddress}</span>
        <CopyButton text={lightningAddress} />
      </div>
      <Qr text={addressCode(lightningAddress)} label={`Lightning address ${lightningAddress}`} />
      <NameForm member={member} />
    </Panel>
  );
}

const LOCKED =
  "The provider first locks your dollars in the contract, which takes a few seconds. What sets them free is the receipt that the payer gets for their bitcoin, so the provider cannot have the one and keep the other.";
const INSTANT =
  "Ready at once. The provider sends your dollars while the payer's bitcoin is still on hold. If it ever kept the bitcoin, the contract would pay you from the provider's deposit. Links and your Lightning address work like this.";

/** Ask for one payment of a set amount. */
function Ask({ member, onPaid }: { member: Member; onPaid: () => void }) {
  const { refresh } = useSession();
  const status = useStatus().data;
  const [invoice, setInvoice] = useInvoice(member.skyjar);
  const [usdc, setUsdc] = useState("5");
  const [note, setNote] = useState("");
  const [locked, setLocked] = useState(true);
  const over = invoice !== null && isFinal(invoice);

  useEffect(() => {
    if (!over) return;
    void refresh();
    onPaid();
    // Once, when it is over. `onPaid` is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, refresh]);

  if (invoice) {
    const word = wordFor(invoice);
    return (
      <Panel
        title={invoice.note || "Ask for an amount"}
        note={
          invoice.lock
            ? "The contract holds your dollars already. The payer's receipt is what sets them free."
            : "Whoever pays this gets a receipt. You get the dollars first."
        }
        aside={<Tag tone={word.tone}>{word.text}</Tag>}
        className="lg:col-span-7"
      >
        <InvoiceCard skyjar={member.skyjar} invoice={invoice} status={status}>
          <button type="button" className="btn-ghost" onClick={() => setInvoice(null)}>
            {over ? "Ask again" : "Ask for something else"}
          </button>
        </InvoiceCard>
      </Panel>
    );
  }

  return (
    <Panel title="Ask for an amount" note="Makes an invoice for one payment. It is good for 15 minutes." className="lg:col-span-7">
      <AskForm
        label="Make the invoice"
        disabled={!usdc.trim()}
        ask={async () => setInvoice(await member.skyjar.receive({ usdc: usdc.trim(), note: note.trim() || undefined, locked }))}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="You get (USDC)">
            <input value={usdc} onChange={(event) => setUsdc(event.target.value)} inputMode="decimal" className="field" required />
          </Field>
          <Field label="What it is for (optional)">
            <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={140} placeholder="Lunch" className="field" />
          </Field>
        </div>
        <div className="space-y-4">
          <div role="group" aria-label="How the dollars are kept safe" className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" aria-pressed={locked} onClick={() => setLocked(true)}>
              Lock it first
            </button>
            <button type="button" className="btn-ghost" aria-pressed={!locked} onClick={() => setLocked(false)}>
              Right away
            </button>
          </div>
          <p className="text-[15px] leading-relaxed text-smoke">{locked ? LOCKED : INSTANT}</p>
        </div>
      </AskForm>
    </Panel>
  );
}
