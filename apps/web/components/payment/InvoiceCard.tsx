// SPDX-License-Identifier: Apache-2.0

"use client";

import { isFinal, type Incoming, type Skyjar, type Status } from "@skyjar/sdk";
import { ActionButton } from "@/components/app/ActionButton";
import { CopyId } from "@/components/app/CopyId";
import { invoiceCode, Qr } from "@/components/app/Qr";
import { Bill, Empty, Explore, Figure } from "@/components/app/ui";
import type { Action } from "@/lib/action";
import { moment, sats, span, usdc } from "@/lib/format";
import { explore } from "@/lib/skyjar";
import { useNow } from "@/lib/useNow";

/** One invoice: the code to scan, what it asks for, and what became of it. */
export function InvoiceCard({
  skyjar,
  invoice,
  status,
  receiver,
  children,
}: {
  skyjar: Skyjar;
  invoice: Incoming;
  status: Status | null;
  /** Who gets the dollars, unless it is the person looking at this. */
  receiver?: string;
  /** What to press once it is over, or instead of paying it. */
  children?: React.ReactNode;
}) {
  const { state, amount, msat, lock, endTx } = invoice;
  if (state === "settled" || state === "made_good") {
    return (
      <div className="space-y-6">
        <Figure label="Paid (USDC)" value={usdc(amount)}>
          It is in {receiver ? `${receiver}'s` : "your"} wallet. {endTx ? <Explore href={explore.tx(endTx)}>See it on Stellar</Explore> : null}
        </Figure>
        {children}
      </div>
    );
  }
  if (isFinal(invoice)) {
    return (
      <div className="space-y-6">
        <Empty>{invoice.problem ?? "Nobody paid this one in time. The code no longer works."}</Empty>
        {children}
      </div>
    );
  }
  return (
    <div className="grid gap-8 sm:grid-cols-[minmax(0,264px)_minmax(0,1fr)]">
      <div className="space-y-3">
        <Qr text={invoiceCode(invoice.invoice)} label="Lightning invoice" />
        <CopyId id={invoice.invoice} className="w-full max-w-[264px]" />
      </div>
      <div className="space-y-6">
        <Figure label="To pay (sats)" value={sats(msat)} />
        <Bill
          rows={[
            { label: receiver ? `${receiver} gets` : "You get", value: `${usdc(amount)} USDC` },
            ...(lock ? [{ label: "Locked for you until", value: <Explore href={explore.tx(lock.tx)}>{moment(lock.until)}</Explore> }] : []),
            { label: "Runs out in", value: <TimeLeft until={invoice.expiresAt} /> },
          ]}
        />
        {status?.sandbox.wallet ? <ActionButton label="Pay it with the test wallet" action={payWithTestWallet(skyjar, invoice)} /> : null}
        <p className="text-xs leading-relaxed text-ash">{whoCanPay(status)}</p>
        {children}
      </div>
    </div>
  );
}

/** The other side of the counter: a Lightning wallet on a node of its own. */
function payWithTestWallet(skyjar: Skyjar, invoice: Incoming): Action {
  return async (say) => {
    say("The test wallet is sending bitcoin over Lightning.");
    const sent = await skyjar.sandbox.pay(invoice);
    if (sent.status === "failed") return { ok: false, message: sent.reason ?? "The test wallet could not pay it." };
    const paid = await skyjar.follow(invoice);
    if (paid.state !== "settled") return { ok: false, message: paid.problem ?? "The payment went back to the test wallet." };
    return {
      ok: true,
      message: `${sats(paid.msat)} sats went in, and ${usdc(paid.amount)} USDC came out.`,
      links: paid.endTx ? [{ label: "Delivery", href: explore.tx(paid.endTx) }] : [],
    };
  };
}

function TimeLeft({ until }: { until: number }) {
  const left = Math.max(0, until - Math.floor(useNow() / 1000));
  return left > 90 ? span(left) : `${left} s`;
}

/** Which wallets can scan this. The Lightning side is a test network too. */
function whoCanPay(status: Status | null): string {
  if (!status?.lightningNetwork) return "";
  if (status.lightningNetwork === "regtest") {
    return "The Lightning side of this test is a private network, so a wallet on your phone cannot reach it. The test wallet runs on its own node and can.";
  }
  return "This is Lightning on Mutinynet, a public test network. A wallet that is set to Mutinynet can scan the code.";
}
