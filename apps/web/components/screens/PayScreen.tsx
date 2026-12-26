// SPDX-License-Identifier: Apache-2.0

"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { isFinal, type PayLink } from "@skyjar/sdk";
import { ActionButton } from "@/components/app/ActionButton";
import { AskForm } from "@/components/app/AskForm";
import { Steps } from "@/components/app/Steps";
import { Empty, Field, Figure, PageHeader, Panel, Tag } from "@/components/app/ui";
import { InvoiceCard } from "@/components/payment/InvoiceCard";
import { useInvoice } from "@/components/payment/useInvoice";
import type { Action } from "@/lib/action";
import { shortAddress, usdc } from "@/lib/format";
import { hueOf } from "@/lib/places";
import { visitor } from "@/lib/skyjar";
import { useLive } from "@/lib/useLive";
import { useStatus } from "@/lib/useStatus";
import { wordFor } from "@/lib/words";

const REFRESH_MS = 15_000;

/** Someone's payment link, as the person paying sees it. */
export function PayScreen({ id }: { id: string }) {
  const { data: link, problem } = useLive(
    useCallback(() => visitor.link(id), [id]),
    REFRESH_MS,
  );
  if (!link) {
    return problem ? (
      <div className="space-y-12">
        <PageHeader title="Pay" hue={hueOf("links")} />
        <Empty>{problem}</Empty>
      </div>
    ) : (
      <div className="card h-96" aria-busy="true" />
    );
  }
  return (
    <div className="space-y-12">
      <PageHeader kicker={`${nameOf(link)} asks you to pay`} title={link.title} hue={hueOf("links")} />
      <div className="grid gap-6 lg:grid-cols-12">
        <Till link={link} />
        <Panel title="What happens" className="lg:col-span-5">
          <Steps
            narrow
            steps={[
              { title: "You pay with bitcoin", note: "From any Lightning wallet. No account, nothing to install." },
              { title: `${nameOf(link)} gets dollars`, note: "Your bitcoin stays on hold until they have them. If they cannot get them, it comes back to you." },
              { title: "You get a receipt", note: "Your wallet keeps it. It proves that you paid, to anyone." },
            ]}
          />
        </Panel>
      </div>
    </div>
  );
}

function Till({ link }: { link: PayLink }) {
  const router = useRouter();
  const status = useStatus().data;
  const [invoice, setInvoice] = useInvoice(visitor);
  const [amount, setAmount] = useState("");
  const ready = link.usdc !== null || amount.trim() !== "";
  const bill = () => visitor.linkInvoice(link.id, link.usdc ? undefined : amount.trim());

  const payFromSkyjar: Action = async () => {
    const { invoice } = await bill();
    router.push(`/send?to=${invoice}`);
    return { ok: true, message: "Your wallet has the bill. Look at the price, then pay it." };
  };

  if (invoice) {
    const word = wordFor(invoice);
    const paid = invoice.state === "settled";
    return (
      <Panel title={paid ? "Thank you" : "Scan to pay"} aside={<Tag tone={word.tone}>{paid ? "Paid" : word.text}</Tag>} className="lg:col-span-7">
        <InvoiceCard skyjar={visitor} invoice={invoice} status={status} receiver={nameOf(link)}>
          {isFinal(invoice) && link.open && !link.once ? (
            <button type="button" className="btn-ghost" onClick={() => setInvoice(null)}>
              Pay again
            </button>
          ) : null}
        </InvoiceCard>
      </Panel>
    );
  }

  if (!link.open) {
    return (
      <Panel title="Nothing to pay" className="lg:col-span-7">
        <Empty>This link is closed, or it was paid already.</Empty>
      </Panel>
    );
  }

  return (
    <Panel title="Pay" className="lg:col-span-7">
      {link.usdc ? <Figure label={`${nameOf(link)} gets (USDC)`} value={usdc(link.usdc)} /> : null}
      <AskForm label="Pay with a Lightning wallet" disabled={!ready} ask={async () => setInvoice(await bill())}>
        {link.usdc ? null : (
          <Field label="How much (USDC)">
            <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="5.00" className="field" required />
          </Field>
        )}
      </AskForm>
      <ActionButton label="Pay from a Skyjar wallet" variant="ghost" className="w-full py-3" disabled={!ready} action={payFromSkyjar} />
    </Panel>
  );
}

/** A chosen name, or enough of the address for someone who has none. */
const nameOf = ({ owner }: PayLink) => (owner.name === owner.address ? shortAddress(owner.address) : owner.name);
