// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { AskForm } from "@/components/app/AskForm";
import { CopyButton } from "@/components/app/CopyId";
import { Field, PageHeader, Panel, Tag } from "@/components/app/ui";
import { Checkout } from "@/components/payment/Checkout";
import { History, useActivity } from "@/components/payment/History";
import { usePayment } from "@/components/payment/usePayment";
import { useRecipient } from "@/components/payment/useRecipient";
import { Members } from "@/components/session/Members";
import type { Member } from "@/components/session/SessionProvider";
import { naira } from "@/lib/format";
import { hueOf } from "@/lib/places";
import { SITE } from "@/lib/site";

const AMOUNTS = [200, 500, 1_000, 2_000];
const EXAMPLE = "0803 123 4567";

export function AirtimeScreen({ phone }: { phone: string }) {
  return (
    <div className="space-y-12">
      <PageHeader
        kicker="Money out"
        title="Airtime"
        hue={hueOf("airtime")}
        lede="Top up a Nigerian phone with your USDC. The contract holds your dollars while the provider sends the airtime."
      />
      <Members>{(member) => <Desk member={member} startPhone={phone} />}</Members>
      <FromAnyWallet />
    </div>
  );
}

function Desk({ member, startPhone }: { member: Member; startPhone: string }) {
  const one = usePayment(member);
  const activity = useActivity(member);
  const [phone, setPhone] = useState(startPhone);
  const [ngn, setNgn] = useState("500");
  const { found, problem, looking } = useRecipient(phone);
  const operator = found?.kind === "airtime" ? found.operator : null;
  const change = (set: (value: string) => void) => (value: string) => {
    one.clear();
    set(value);
  };

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-12">
        <Panel
          title="Top up a phone"
          note="No real phone is topped up yet. The locking, the paying and the refund are real, on Stellar testnet."
          aside={<Tag tone="wait">Top-ups simulated</Tag>}
          className="lg:col-span-7"
        >
          <AskForm label="See the price" disabled={!operator || !ngn} ask={() => one.price({ to: phone.trim(), ngn: Number(ngn) })}>
            <div>
              <Field label="Phone number">
                <input
                  value={phone}
                  onChange={(event) => change(setPhone)(event.target.value)}
                  placeholder={EXAMPLE}
                  inputMode="tel"
                  autoComplete="off"
                  className="field"
                  required
                />
              </Field>
              <p className="mt-2 min-h-5 text-[13px] leading-5 text-ash" aria-live="polite">
                {operator ? (
                  <span className="text-mint">{operator}</span>
                ) : looking ? (
                  "Finding the operator…"
                ) : problem || found ? (
                  <span className="text-rose">That is not a Nigerian mobile number.</span>
                ) : (
                  <>
                    Any Nigerian number works.{" "}
                    <button type="button" className="text-sky underline underline-offset-4" onClick={() => change(setPhone)(EXAMPLE)}>
                      Use an example
                    </button>
                  </>
                )}
              </p>
            </div>
            <div>
              <Field label="Amount (₦)">
                <input value={ngn} onChange={(event) => change(setNgn)(event.target.value.replace(/\D/g, ""))} inputMode="numeric" className="field" required />
              </Field>
              <div className="mt-3 flex flex-wrap gap-2">
                {AMOUNTS.map((amount) => (
                  <button key={amount} type="button" className="btn-ghost" aria-pressed={ngn === String(amount)} onClick={() => change(setNgn)(String(amount))}>
                    {naira(amount)}
                  </button>
                ))}
              </div>
            </div>
          </AskForm>
        </Panel>

        <Checkout one={one} onDone={() => void activity.reload()} idle={<HowItWorks />} />
      </div>

      <History
        title="Top-ups"
        activity={activity}
        address={member.account.address}
        keep={(record) => record.type === "payment" && record.kind === "airtime"}
        empty="No top-ups yet."
      />
    </>
  );
}

function HowItWorks() {
  return (
    <div className="space-y-4 text-[15px] leading-relaxed text-smoke">
      <p>The contract locks the price, and a bond from the provider next to it.</p>
      <p>
        The provider sends the airtime, says so, and is paid. If the top-up fails, the contract gives you all of it back. If the provider goes
        quiet, you get its bond as well.
      </p>
      <p>A top-up leaves no receipt that a contract can check, so here you take the provider&rsquo;s word that it was sent.</p>
      <p>
        Want to see one fail? Any number that ends in <span className="font-mono text-paper">0000</span> does, on purpose.
      </p>
    </div>
  );
}

/** The other way round: a phone number as a Lightning address. */
function FromAnyWallet() {
  const address = `08031234567@${SITE.host}`;
  return (
    <Panel title="From any Lightning wallet" note="A phone number at this site is a Lightning address. Whoever pays it buys airtime for that phone, without a Skyjar wallet.">
      <div className="panel-subtle flex flex-wrap items-center justify-between gap-4 px-4 py-3">
        <span className="min-w-0 break-all font-mono text-[15px] text-paper">{address}</span>
        <CopyButton text={address} />
      </div>
    </Panel>
  );
}
