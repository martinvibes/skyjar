// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useState } from "react";
import { Flight } from "@/components/flows/Flight";
import { useFlows, useMember } from "@/components/flows/FlowsProvider";
import { InvoiceCode } from "@/components/money/InvoiceCode";
import { TransferView } from "@/components/money/TransferView";
import { useInvoice } from "@/components/money/useInvoice";
import { useMoney, useOnScreen } from "@/components/session/MoneyProvider";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Choice } from "@/components/ui/Choice";
import { AmountField, TextField } from "@/components/ui/Field";
import { SheetBody, SheetHead, SheetTitle } from "@/components/ui/Sheet";
import { useForm } from "@/components/ui/useForm";
import { exactAmount, problemWithAmount, tooMuch } from "@/lib/amount";
import { explain, type Trouble } from "@/lib/explain";
import { usdc } from "@/lib/format";
import { useStatus } from "@/lib/useStatus";
import { hasEnded, storyOfIncoming } from "@/lib/words";

/** How the dollars are kept safe while the bitcoin is on its way. */
const WAYS = {
  lock: { text: "Lock it first", means: "The provider locks your dollars in the contract before anyone pays. That takes a few seconds. The payer's receipt opens the lock." },
  now: { text: "Right away", means: "The code is ready at once, and the dollars come as the payment does. If the provider ever kept a payment, its deposit pays you." },
};
type Way = keyof typeof WAYS;

/** Ask for one payment of a set amount, and watch it come in. */
export default function AskFlow() {
  const { skyjar, open: openAccount } = useMember();
  const { refresh } = useMoney();
  const { open, close } = useFlows();
  const { data: status } = useStatus();
  const [invoice, setInvoice] = useInvoice(skyjar);
  const [amount, setAmount] = useState("5");
  const [note, setNote] = useState("");
  const [way, setWay] = useState<Way>("lock");
  const [making, setMaking] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const limits = { most: status?.maxPayment };
  const { form, attempt, problem, submit } = useForm({ amount: problemWithAmount(amount, limits) });
  useOnScreen(invoice?.hash ?? null, invoice !== null && hasEnded(invoice));

  // The balance behind the sheet moves when the payment does.
  const state = invoice?.state;
  useEffect(() => {
    if (state) void refresh();
  }, [state, refresh]);

  async function ask() {
    setMaking(true);
    setTrouble(null);
    try {
      await openAccount();
      setInvoice(await skyjar.receive({ usdc: exactAmount(amount), note: note.trim() || undefined, locked: way === "lock" }));
    } catch (error) {
      setTrouble(explain(error, "There is no invoice yet"));
    } finally {
      setMaking(false);
    }
  }

  if (invoice?.state === "waiting") {
    return (
      <>
        <SheetHead title={invoice.note || "Ready to be paid"} onBack={() => setInvoice(null)} />
        <SheetBody>
          <InvoiceCode skyjar={skyjar} invoice={invoice} />
        </SheetBody>
      </>
    );
  }

  if (invoice) {
    const over = hasEnded(invoice);
    return (
      <TransferView transfer={invoice} story={storyOfIncoming(invoice)}>
        <Button look={over ? "solid" : "quiet"} className="w-full" onClick={close}>
          {over ? "Done" : "Go on in the background"}
        </Button>
        {invoice.state === "expired" ? (
          <Button look="soft" className="w-full" onClick={() => setInvoice(null)}>
            Ask again
          </Button>
        ) : null}
      </TransferView>
    );
  }

  if (making && way === "lock") {
    return (
      <>
        <Flight pose={{ night: "filling", dawn: "empty" }} />
        <SheetBody className="text-center">
          <SheetTitle className="text-[26px] leading-[34px]">Locking your dollars</SheetTitle>
          <p className="mx-auto mt-1.5 max-w-[340px] pb-6 text-[15.5px] leading-[23px] text-pewter">
            The provider puts {usdc(exactAmount(amount))} USDC in the contract for you, before anyone has paid.
          </p>
        </SheetBody>
      </>
    );
  }

  return (
    <>
      <SheetHead title="Ask for an amount" onBack={() => open("address")} />
      <SheetBody>
        <form ref={form} noValidate onSubmit={submit(() => void ask())} className="space-y-3">
          <AmountField label="You get" value={amount} onChange={setAmount} problem={problem("amount") ?? tooMuch(amount, limits)} attempt={attempt} />
          <TextField label="What it is for" value={note} onChange={(event) => setNote(event.target.value)} maxLength={140} placeholder="Lunch, if you like" />
          <Choice label="How your dollars are kept safe" options={OPTIONS} value={way} onChange={setWay} />
          <p key={way} className="animate-appear px-1 pb-2 pt-1 text-[14.5px] leading-[22px] text-pewter">
            {WAYS[way].means}
          </p>
          {trouble ? <Alert {...trouble} /> : null}
          <Button type="submit" className="w-full" busy={making}>
            Make the invoice
          </Button>
        </form>
      </SheetBody>
    </>
  );
}

const OPTIONS = (Object.keys(WAYS) as Way[]).map((value) => ({ value, text: WAYS[value].text }));
