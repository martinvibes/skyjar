// SPDX-License-Identifier: Apache-2.0

"use client";

import { DONE, Flight, poseOfIncoming, poseOfPayment, type Pose } from "@/components/flows/Flight";
import { CopyId } from "@/components/ui/Copy";
import { Facts, Outside, type Fact } from "@/components/ui/Page";
import { SheetBody, SheetTitle } from "@/components/ui/Sheet";
import { explore } from "@/lib/skyjar";
import { useNow } from "@/lib/useNow";
import { hasEnded, type Story, type Transfer } from "@/lib/words";

/** A payment as it stands: its kite, its story, and a proof for every step so far. */
export function TransferView({ transfer, story, facts = [], children }: { transfer: Transfer; story: Story; facts?: Fact[]; children?: React.ReactNode }) {
  const rows = [...facts, ...proofsOf(transfer)];
  const countdown = transfer.type === "payment" && transfer.drill && !hasEnded(transfer);
  return (
    <>
      <Flight pose={poseOf(transfer)} />
      <SheetBody className="text-center">
        <div key={story.title} aria-live="polite" className="animate-appear">
          <SheetTitle className="text-[26px] leading-[34px]">{story.title}</SheetTitle>
          <p className="mx-auto mt-1.5 max-w-[340px] text-[15.5px] leading-[23px] text-pewter">{story.note}</p>
        </div>
        {countdown ? <Countdown until={transfer.deadline} /> : null}
        {rows.length > 0 ? (
          <div className="mt-6">
            <Facts boxed rows={rows} />
          </div>
        ) : null}
        {children ? <div className="mt-5 space-y-2.5">{children}</div> : null}
      </SheetBody>
    </>
  );
}

function poseOf(transfer: Transfer): Pose {
  if (transfer.type === "deposit") return DONE;
  return transfer.type === "payment" ? poseOfPayment(transfer) : poseOfIncoming(transfer);
}

/** Seconds until the contract stops waiting for the provider. */
function Countdown({ until }: { until: number }) {
  const left = Math.max(0, Math.ceil(until - useNow() / 1000));
  return (
    <p className="mt-5 text-[15px] text-ash">
      <span className="mr-2 text-[34px] font-medium tabular-nums tracking-tight text-paper">{left}</span>
      {left === 1 ? "second" : "seconds"} left for the provider
    </p>
  );
}

function proofsOf(transfer: Transfer): Fact[] {
  const seen = (label: string, tx: string | null | undefined): Fact[] => (tx ? [{ label, value: <Outside href={explore.tx(tx)}>On Stellar</Outside> }] : []);
  if (transfer.type === "deposit") return seen("Transaction", transfer.tx);
  const receipt: Fact[] = transfer.preimage ? [{ label: "Receipt", value: <CopyId id={transfer.preimage} what="the receipt" /> }] : [];
  if (transfer.type === "payment") {
    return [
      ...seen(transfer.kind === "usdc" ? "Sent" : "Locked", transfer.lockTx),
      ...receipt,
      ...seen(transfer.state === "refunded" ? "Given back" : "Provider paid", transfer.endTx),
    ];
  }
  return [
    ...seen("Locked for you", transfer.lock?.tx),
    ...receipt,
    ...seen(transfer.state === "returned" ? "Taken back" : "Delivered", transfer.endTx),
  ];
}
