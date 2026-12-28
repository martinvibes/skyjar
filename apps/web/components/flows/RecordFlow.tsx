// SPDX-License-Identifier: Apache-2.0

"use client";

import type { FlowProps } from "@/components/flows/flows";
import { useFlows, useMember } from "@/components/flows/FlowsProvider";
import { InvoiceCode } from "@/components/money/InvoiceCode";
import { TransferView } from "@/components/money/TransferView";
import { useMoney, useOnScreen } from "@/components/session/MoneyProvider";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CopyId } from "@/components/ui/Copy";
import { Operator } from "@/components/ui/Operator";
import { Empty, type Fact } from "@/components/ui/Page";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";
import { dayOf, timeOf, usdc } from "@/lib/format";
import { hasEnded, idOf, storyOf, type Transfer } from "@/lib/words";

/** A payment from the activity, whether it is over or still on its way. */
export default function RecordFlow({ id }: FlowProps["record"]) {
  const { account, skyjar } = useMember();
  const { activity } = useMoney();
  const { close } = useFlows();
  const transfer = activity?.find((one) => idOf(one) === id);
  useOnScreen(id, transfer !== undefined && hasEnded(transfer));

  if (!transfer) {
    return (
      <>
        <SheetHead title="Payment" />
        <SheetBody>
          <Empty icon="look" title="It is not in your activity" note="Close this and open it again from the list." />
        </SheetBody>
      </>
    );
  }
  if (transfer.type === "incoming" && transfer.state === "waiting") {
    return (
      <>
        <SheetHead title={transfer.note || "Ready to be paid"} />
        <SheetBody>
          <InvoiceCode skyjar={skyjar} invoice={transfer} />
        </SheetBody>
      </>
    );
  }

  const reference = referenceOf(transfer);
  return (
    <TransferView transfer={transfer} story={storyOf(transfer, account.address)} facts={factsOf(transfer, account.address)}>
      {reference ? (
        <ButtonLink look="soft" className="w-full" href={`/verify?q=${reference}`} onClick={close}>
          Ask the contract about it
        </ButtonLink>
      ) : null}
      <Button look="quiet" className="w-full" onClick={close}>
        Close
      </Button>
    </TransferView>
  );
}

function factsOf(transfer: Transfer, address: string): Fact[] {
  const when = { label: "When", value: `${dayOf(transfer.createdAt)}, ${timeOf(transfer.createdAt)}` };
  if (transfer.type === "deposit") return [...(transfer.gift ? [] : [{ label: "From", value: <CopyId id={transfer.from} what="the address" /> }]), when];
  if (transfer.type === "incoming") return [...(transfer.note ? [{ label: "For", value: transfer.note }] : []), when];
  if (transfer.payer !== address) return [when];
  return [
    ...(transfer.airtime ? [{ label: "Operator", value: <Operator name={transfer.airtime.operator} /> }] : []),
    { label: "You paid", value: `${usdc(transfer.amount)} USDC` },
    ...(transfer.kind === "usdc" ? [] : [{ label: "Fee", value: `${usdc(transfer.fee)} USDC, included` }]),
    when,
  ];
}

/** What to look a payment up by, when the contract has something on it. */
function referenceOf(transfer: Transfer): string | null {
  if (transfer.type === "deposit") return null;
  if (transfer.type === "payment") return transfer.airtime?.order ?? (transfer.kind === "lightning" ? transfer.hash : null);
  return transfer.preimage !== null || transfer.drill ? transfer.hash : null;
}
