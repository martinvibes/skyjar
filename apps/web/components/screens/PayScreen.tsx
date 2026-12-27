// SPDX-License-Identifier: Apache-2.0

"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import type { Incoming, PayLink } from "@skyjar/sdk";
import { InvoiceCode } from "@/components/money/InvoiceCode";
import { TransferView } from "@/components/money/TransferView";
import { useInvoice } from "@/components/money/useInvoice";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { AmountField } from "@/components/ui/Field";
import { Empty, Loading } from "@/components/ui/Page";
import { Resize } from "@/components/ui/Resize";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";
import { useForm } from "@/components/ui/useForm";
import { exactAmount, problemWithAmount, tooMuch } from "@/lib/amount";
import { explain, type Trouble } from "@/lib/explain";
import { shortAddress, usdc } from "@/lib/format";
import { visitor } from "@/lib/skyjar";
import { useLive } from "@/lib/useLive";
import { useStatus } from "@/lib/useStatus";
import { hasEnded, storyOfIncoming } from "@/lib/words";

const REFRESH_MS = 15_000;

/** Someone's payment link, as the person paying sees it. */
export function PayScreen({ id }: { id: string }) {
  const { data: link, problem } = useLive(
    useCallback(() => visitor.link(id), [id]),
    REFRESH_MS,
  );
  const [invoice, setInvoice] = useInvoice(visitor);
  return (
    <div className="relative mx-auto w-full max-w-[440px] rounded-sheet bg-slate shadow-[0_32px_90px_rgba(0,0,0,0.6)] ring-1 ring-inset ring-white/[0.08]">
      <Resize>
        <div className="overflow-clip rounded-sheet">
          {link ? (
            <div key={invoice ? (invoice.state === "waiting" ? "code" : "story") : "till"} className="animate-appear">
              <Counter link={link} invoice={invoice} onInvoice={setInvoice} />
            </div>
          ) : (
            <div className="p-6">{problem ? <Empty icon="link" title="There is nothing to pay here" note={problem} /> : <Loading />}</div>
          )}
        </div>
      </Resize>
    </div>
  );
}

function Counter({ link, invoice, onInvoice }: { link: PayLink; invoice: Incoming | null; onInvoice: (invoice: Incoming | null) => void }) {
  const name = nameOf(link);
  if (!invoice) return <Till link={link} onInvoice={onInvoice} />;
  if (invoice.state === "waiting") {
    return (
      <>
        <SheetHead title="Scan to pay" onBack={() => onInvoice(null)} />
        <SheetBody>
          <InvoiceCode skyjar={visitor} invoice={invoice} receiver={name} />
        </SheetBody>
      </>
    );
  }
  return (
    <TransferView transfer={invoice} story={storyOfIncoming(invoice, name)}>
      {hasEnded(invoice) && link.open && !link.once ? (
        <Button look="soft" className="w-full" onClick={() => onInvoice(null)}>
          Pay again
        </Button>
      ) : null}
    </TransferView>
  );
}

type Way = "lightning" | "skyjar";

function Till({ link, onInvoice }: { link: PayLink; onInvoice: (invoice: Incoming) => void }) {
  const router = useRouter();
  const { data: status } = useStatus();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState<Way | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const limits = { most: status?.maxPayment };
  const { form, attempt, problem, submit } = useForm({ amount: link.usdc ? null : problemWithAmount(amount, limits) });

  async function bill(way: Way) {
    setBusy(way);
    setTrouble(null);
    try {
      const invoice = await visitor.linkInvoice(link.id, link.usdc ? undefined : exactAmount(amount));
      if (way === "skyjar") return router.push(`/send?to=${invoice.invoice}`);
      onInvoice(invoice);
    } catch (error) {
      setTrouble(explain(error, "This cannot be paid right now"));
      setBusy(null);
    }
  }

  return (
    <SheetBody className="pt-8 text-center">
      <Avatar address={link.owner.address} name={link.owner.name} className="mx-auto h-16 w-16 text-[25px]" />
      <p className="mt-4 text-[15.5px] text-pewter">{nameOf(link)} asks you to pay</p>
      <h1 className="mx-auto mt-1 max-w-[340px] text-[26px] font-semibold leading-[33px] tracking-tight">{link.title}</h1>
      {link.usdc ? (
        <p className="pb-3 pt-6 text-[50px] font-medium leading-[56px] tracking-[-0.03em] tabular-nums">
          {usdc(link.usdc)} <span className="text-[20px] tracking-normal text-ash">USDC</span>
        </p>
      ) : null}
      {link.open ? (
        <form ref={form} noValidate onSubmit={submit(() => void bill("lightning"))} className="mt-5 space-y-2.5 text-left">
          {link.usdc ? null : <AmountField label="How much" value={amount} onChange={setAmount} problem={problem("amount") ?? tooMuch(amount, limits)} attempt={attempt} />}
          {trouble ? <Alert {...trouble} /> : null}
          <Button type="submit" className="w-full" busy={busy === "lightning"} disabled={busy !== null}>
            Pay with a Lightning wallet
          </Button>
          <Button look="soft" className="w-full" busy={busy === "skyjar"} disabled={busy !== null} onClick={submit(() => void bill("skyjar"))}>
            Pay from a Skyjar wallet
          </Button>
          <p className="mx-auto max-w-[330px] pt-2 text-center text-[13.5px] leading-5 text-ash">
            {nameOf(link)} gets dollars. Your bitcoin stays on hold until they have them, and your wallet keeps the receipt.
          </p>
        </form>
      ) : (
        <p className="pb-3 pt-6 text-[15.5px] leading-[23px] text-pewter">This link is closed, or somebody has paid it already. There is nothing left to pay.</p>
      )}
    </SheetBody>
  );
}

/** A chosen name, or enough of the address for someone who has none. */
const nameOf = ({ owner }: PayLink) => (owner.name === owner.address ? shortAddress(owner.address) : owner.name);
