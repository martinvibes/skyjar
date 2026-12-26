// SPDX-License-Identifier: Apache-2.0

"use client";

import { isFinal, type Payment } from "@skyjar/sdk";
import { ActionButton } from "@/components/app/ActionButton";
import { Bill, Figure, Panel, Tag } from "@/components/app/ui";
import { Journey } from "@/components/payment/Journey";
import type { OnePayment } from "@/components/payment/usePayment";
import { moment, naira, sats, usdc } from "@/lib/format";
import { wordFor } from "@/lib/words";

/** The right half of every paying screen: how it works, then the price, then
 *  the payment as it happens. */
export function Checkout({ one, idle, onDone }: { one: OnePayment; idle: React.ReactNode; onDone?: () => void }) {
  const { offer, payment, send, clear } = one;

  if (payment) {
    const word = wordFor(payment);
    return (
      <Panel title={isFinal(payment) ? "How it went" : "How it is going"} aside={<Tag tone={word.tone}>{word.text}</Tag>} className="lg:col-span-5">
        <Journey payment={payment} />
        {isFinal(payment) ? (
          <button type="button" className="btn-ghost" onClick={clear}>
            Make another
          </button>
        ) : null}
      </Panel>
    );
  }

  if (offer) {
    const { amount, recipient, drill } = offer.payment;
    return (
      <Panel title="The price" note={drill ? "This provider will lock its bond and then do nothing, so you can see what that costs it." : undefined} className="lg:col-span-5">
        <Figure label="You pay (USDC)" value={usdc(amount)}>
          Exactly {amount}. That is all your signature allows.
        </Figure>
        <Bill rows={rowsOf(offer.payment)} />
        <div className="space-y-3">
          <ActionButton label={`Pay ${usdc(amount)} USDC`} title={`Pay ${recipient}`} action={send} onDone={onDone} />
          <button type="button" className="btn-ghost w-full py-3" onClick={clear}>
            Not now
          </button>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title="How it works" className="lg:col-span-5">
      {idle}
    </Panel>
  );
}

function rowsOf({ kind, recipient, amount, fee, bond, msat, airtime, deadline }: Payment) {
  if (kind === "usdc") {
    return [
      { label: "To", value: recipient },
      { label: "They get", value: `${usdc(amount)} USDC` },
      { label: "Fee", value: "None" },
    ];
  }
  return [
    { label: "To", value: recipient },
    { label: "They get", value: airtime ? `${naira(airtime.ngn)} of airtime` : `${sats(msat ?? 0)} sats` },
    { label: "Fee, already in the price", value: `${usdc(fee)} USDC` },
    { label: "The provider puts up", value: `${usdc(bond)} USDC` },
    { label: "No receipt? You get it all back after", value: moment(deadline) },
  ];
}
