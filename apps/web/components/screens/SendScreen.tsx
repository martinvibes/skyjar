// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { useState } from "react";
import type { Recipient } from "@skyjar/sdk";
import { AskForm } from "@/components/app/AskForm";
import { ActionButton } from "@/components/app/ActionButton";
import { Field, PageHeader, Panel, Rows, Tag } from "@/components/app/ui";
import { Checkout } from "@/components/payment/Checkout";
import { History, useActivity } from "@/components/payment/History";
import { usePayment } from "@/components/payment/usePayment";
import { useRecipient } from "@/components/payment/useRecipient";
import { Members } from "@/components/session/Members";
import type { Member } from "@/components/session/SessionProvider";
import { sats, usdc, usdcOf } from "@/lib/format";
import { hueOf } from "@/lib/places";

/** What a link into this screen can fill in. */
export type Draft = { to: string; amount: string; drill: boolean };

const TEST_INVOICE_SATS = 5_000;

export function SendScreen({ draft }: { draft: Draft }) {
  return (
    <div className="space-y-12">
      <PageHeader
        kicker="Money out"
        title="Send"
        hue={hueOf("send")}
        lede="Pay any Lightning invoice or address with your USDC. A contract holds your dollars until there is proof that the other side got paid."
      />
      <Members>{(member) => <Desk member={member} draft={draft} />}</Members>
    </div>
  );
}

function Desk({ member, draft }: { member: Member; draft: Draft }) {
  const one = usePayment(member);
  const activity = useActivity(member);
  const [form, setForm] = useState({ ...draft, note: "" });
  const { found, problem, looking } = useRecipient(form.to);
  const fixed = fixedAmount(found);
  const fill = (change: Partial<typeof form>) => {
    one.clear();
    setForm((now) => ({ ...now, ...change }));
  };

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-12">
        <Panel
          title="Pay someone"
          note={`You have ${usdcOf(member.balance)} USDC.`}
          aside={form.drill ? <Tag tone="stop">Provider told to do nothing</Tag> : null}
          className="lg:col-span-7"
        >
          <AskForm
            label="See the price"
            disabled={!found || found.kind === "airtime" || (!fixed && !form.amount)}
            ask={() => one.price({ to: form.to.trim(), usdc: fixed ? undefined : form.amount.trim(), note: form.note.trim() || undefined, drill: form.drill || undefined })}
          >
            <div>
              <Field label="To">
                <input
                  value={form.to}
                  onChange={(event) => fill({ to: event.target.value })}
                  placeholder="lnbc…, name@wallet.com, or a Skyjar name"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="field"
                  required
                />
              </Field>
              <Who found={found} problem={problem} looking={looking} phone={form.to} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="They get (USDC)">
                <input
                  value={fixed ?? form.amount}
                  onChange={(event) => fill({ amount: event.target.value })}
                  disabled={fixed !== null}
                  inputMode="decimal"
                  placeholder="5.00"
                  className="field disabled:text-ash"
                  required
                />
              </Field>
              <Field label="Note (optional)">
                <input value={form.note} onChange={(event) => fill({ note: event.target.value })} maxLength={140} className="field" />
              </Field>
            </div>
          </AskForm>
        </Panel>

        <Checkout one={one} onDone={() => void activity.reload()} idle={<HowItWorks />} />
      </div>

      <Panel title="Nobody to pay?" note="Everything here works with test money, so press anything.">
        <Rows
          items={[
            {
              title: "Pay a shop",
              note: "The shop is a Lightning wallet on its own node. It knows nothing about Stellar and only ever sees bitcoin.",
              aside: <Fill onClick={() => fill({ to: "shop", amount: "2", drill: false })}>Fill it in</Fill>,
            },
            {
              title: "Pay an invoice",
              note: `The same wallet writes a new invoice for ${TEST_INVOICE_SATS.toLocaleString("en-US")} sats, like a till would.`,
              aside: (
                <ActionButton
                  label="Get an invoice"
                  variant="ghost"
                  action={async () => {
                    const invoice = await member.skyjar.sandbox.invoice(TEST_INVOICE_SATS, "Coffee and a bun");
                    fill({ to: invoice, amount: "", drill: false });
                    return { ok: true, message: "It is in the box above. See the price, then pay it." };
                  }}
                />
              ),
            },
            {
              title: "Watch a provider do nothing",
              note: "It takes your payment, locks its bond, and then ignores you. After 75 seconds the contract gives you your dollars back and the bond on top.",
              aside: <Fill onClick={() => fill({ to: "shop", amount: "2", drill: true })}>Set it up</Fill>,
            },
            {
              title: "Pay a friend",
              note: "Have them open Skyjar and send to the name in their Lightning address. It goes straight there in USDC, with no fee.",
              aside: <Tag>Needs a friend</Tag>,
            },
          ]}
        />
      </Panel>

      <History
        title="Sent"
        activity={activity}
        address={member.account.address}
        keep={(record) => record.type === "payment" && record.payer === member.account.address}
        empty="Nothing sent yet."
      />
    </>
  );
}

/** The recipient sometimes says how much. Then it is not up to the payer. */
function fixedAmount(found: Recipient | null): string | null {
  if (found?.usdc) return usdc(found.usdc);
  return found?.msat ? `${sats(found.msat)} sats` : null;
}

function Who({ found, problem, looking, phone }: { found: Recipient | null; problem: string | null; looking: boolean; phone: string }) {
  let words: React.ReactNode = "An invoice, a Lightning address, a $cashtag, a Skyjar name or link, or a Stellar address.";
  if (looking) words = "Looking them up…";
  if (problem) words = <span className="text-rose">{problem}</span>;
  if (found) {
    const how = { lightning: "over Lightning", usdc: "straight in USDC, no fee", airtime: "is a phone" }[found.kind];
    words = (
      <span className="text-mint">
        {found.label}, {how}.{" "}
        {found.kind === "airtime" ? (
          <Link href={`/airtime?phone=${encodeURIComponent(phone.trim())}`} className="underline underline-offset-4">
            Top it up
          </Link>
        ) : null}
      </span>
    );
  }
  return (
    <p className="mt-2 min-h-5 text-[13px] leading-5 text-ash" aria-live="polite">
      {words}
    </p>
  );
}

function Fill({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  function press() {
    onClick();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  return (
    <button type="button" className="btn-ghost" onClick={press}>
      {children}
    </button>
  );
}

function HowItWorks() {
  return (
    <div className="space-y-4 text-[15px] leading-relaxed text-smoke">
      <p>You sign once. The contract locks your dollars, and next to them a bond that belongs to the provider.</p>
      <p>
        The provider pays the Lightning side first, from its own money. Getting paid gives out a receipt, and only that receipt unlocks your
        dollars.
      </p>
      <p>No receipt before the deadline? You get your dollars back and keep the bond. Nobody has to agree to it.</p>
    </div>
  );
}
