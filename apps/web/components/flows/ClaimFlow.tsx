// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { Flight } from "@/components/flows/Flight";
import { useFlows } from "@/components/flows/FlowsProvider";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextArea, TextField } from "@/components/ui/Field";
import { Facts, Outside } from "@/components/ui/Page";
import { SheetBody, SheetHead, SheetTitle } from "@/components/ui/Sheet";
import { useForm } from "@/components/ui/useForm";
import { callForUnpaid, hashOf, sendFromAnyone } from "@/lib/check";
import { explain, type Trouble } from "@/lib/explain";
import { explore } from "@/lib/skyjar";

/** For real trouble: a receipt for a payment that never reached its receiver.
 *  Nobody has to be signed in for this, and Skyjar's server is not needed. */
export default function ClaimFlow() {
  const { close } = useFlows();
  const [invoice, setInvoice] = useState("");
  const [receipt, setReceipt] = useState("");
  const [terms, setTerms] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [done, setDone] = useState<{ tx: string; note: string } | null>(null);
  const { form, attempt, problem, submit } = useForm({
    invoice: invoice.trim() === "" ? "Paste the invoice that was paid." : null,
    receipt: hashOf(receipt) === null ? "A receipt is 64 characters long, from 0 to 9 and a to f." : null,
  });

  async function claim() {
    setTrouble(null);
    setSaid("Reading the invoice.");
    try {
      const bill = invoice.trim().replace(/^lightning:/i, "").toLowerCase();
      const call = await callForUnpaid(bill, receipt.trim().toLowerCase(), terms.trim());
      const tx = await sendFromAnyone(call, setSaid);
      setDone({
        tx,
        note:
          call.method === "claim_lock"
            ? "They were locked for them all along. The receipt opened the lock."
            : "Everything they were owed and a tenth on top, out of the provider's deposit.",
      });
    } catch (error) {
      setTrouble(explain(error, "The contract did not pay"));
    } finally {
      setSaid(null);
    }
  }

  if (done) {
    return (
      <>
        <Flight pose={{ night: "full", dawn: "full", end: "done" }} />
        <SheetBody className="text-center">
          <SheetTitle className="text-[26px] leading-[34px]">The receiver has their dollars</SheetTitle>
          <p className="mx-auto mb-6 mt-1.5 max-w-[340px] text-[15.5px] leading-[23px] text-pewter">{done.note}</p>
          <Facts boxed rows={[{ label: "Paid out", value: <Outside href={explore.tx(done.tx)}>On Stellar</Outside> }]} />
          <Button className="mt-5 w-full" onClick={close}>
            Done
          </Button>
        </SheetBody>
      </>
    );
  }

  return (
    <>
      <SheetHead title="Show it to the contract" />
      <SheetBody>
        <form ref={form} noValidate onSubmit={submit(() => void claim())} className="space-y-3">
          <TextArea label="The invoice" rows={3} value={invoice} onChange={(event) => setInvoice(event.target.value)} spellCheck={false} placeholder="lnbc…" className="break-all" problem={problem("invoice")} attempt={attempt} />
          <TextField label="The receipt" value={receipt} onChange={(event) => setReceipt(event.target.value)} spellCheck={false} autoComplete="off" placeholder="64 letters and digits" problem={problem("receipt")} attempt={attempt} hint="Wallets also call it the preimage." />
          <TextArea label="What the provider signed" rows={2} value={terms} onChange={(event) => setTerms(event.target.value)} spellCheck={false} className="break-all" hint="Skyjar's server fills this in. If that is gone, paste the LNURL metadata your wallet kept." />
          {trouble ? <Alert {...trouble} /> : null}
          <Button type="submit" className="w-full" busy={said !== null}>
            {said ?? "Pay the receiver"}
          </Button>
        </form>
      </SheetBody>
    </>
  );
}
