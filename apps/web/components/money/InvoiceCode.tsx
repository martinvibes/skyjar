// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import type { Incoming, Skyjar, Status } from "@skyjar/sdk";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/Copy";
import { invoiceCode, Qr } from "@/components/ui/Qr";
import { notify } from "@/components/ui/toast";
import { explain } from "@/lib/explain";
import { sats, span, usdc } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { useStatus } from "@/lib/useStatus";

/** An invoice waiting to be paid: the code to scan, and what it asks for. */
export function InvoiceCode({ skyjar, invoice, receiver }: { skyjar: Skyjar; invoice: Incoming; receiver?: string }) {
  const { data: status } = useStatus();
  return (
    <div className="text-center">
      <Qr text={invoiceCode(invoice.invoice)} label="Lightning invoice" />
      <p className="mt-5 text-[32px] font-medium leading-10 tracking-tight tabular-nums">
        {sats(invoice.msat)} <span className="text-[18px] text-ash">sats</span>
      </p>
      <p className="mt-0.5 text-[15.5px] text-pewter">
        {receiver ? `${receiver} gets` : "You get"} {usdc(invoice.amount)} USDC
      </p>
      <div className="mt-6 space-y-2.5">
        {status?.sandbox.wallet ? <PayIt skyjar={skyjar} invoice={invoice} /> : null}
        <CopyButton text={invoice.invoice} label="Copy the invoice" className="w-full" />
      </div>
      <p className="mx-auto mt-4 max-w-[340px] text-[13.5px] leading-5 text-ash">
        Good for <TimeLeft until={invoice.expiresAt} />. {whoCanPay(status)}
      </p>
    </div>
  );
}

/** The other side of the counter: a Lightning wallet on a node of its own. */
function PayIt({ skyjar, invoice }: { skyjar: Skyjar; invoice: Incoming }) {
  const [busy, setBusy] = useState(false);

  async function pay() {
    setBusy(true);
    try {
      const { status, reason } = await skyjar.sandbox.pay(invoice);
      if (status === "failed") notify.problem({ title: "The test wallet did not pay", note: reason ?? "Try again in a moment." });
    } catch (error) {
      notify.problem(explain(error, "The test wallet did not pay"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button className="w-full" busy={busy} onClick={() => void pay()}>
      Pay it with the test wallet
    </Button>
  );
}

function TimeLeft({ until }: { until: number }) {
  const left = Math.max(0, until - Math.floor(useNow() / 1000));
  return <span className="tabular-nums">{span(left)}</span>;
}

/** Which wallets can scan this. The Lightning side is a test network too. */
function whoCanPay(status: Status | null): string {
  if (!status?.lightningNetwork) return "";
  if (status.lightningNetwork === "regtest") return "This Lightning network is a private test, so only the test wallet can reach it.";
  return "This is Lightning on Mutinynet, a public test network. Use a wallet that is set to it.";
}
