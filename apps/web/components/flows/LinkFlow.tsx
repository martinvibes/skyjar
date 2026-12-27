// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import type { OwnPayLink } from "@skyjar/sdk";
import type { FlowProps } from "@/components/flows/flows";
import { useMember } from "@/components/flows/FlowsProvider";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Choice } from "@/components/ui/Choice";
import { CopyButton } from "@/components/ui/Copy";
import { AmountField, TextField } from "@/components/ui/Field";
import { Facts, Outside } from "@/components/ui/Page";
import { Qr } from "@/components/ui/Qr";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";
import { notify } from "@/components/ui/toast";
import { useForm } from "@/components/ui/useForm";
import { exactAmount, problemWithAmount } from "@/lib/amount";
import { explain, type Trouble } from "@/lib/explain";
import { usdc } from "@/lib/format";

/** Makes a link, or shows one that is there already. */
export default function LinkFlow({ link: given, onChange }: FlowProps["link"]) {
  const [link, setLink] = useState(given);
  if (!link) {
    return (
      <NewLink
        onMade={(made) => {
          setLink(made);
          onChange?.();
        }}
      />
    );
  }
  return <Share link={link} onClosed={onChange} />;
}

const TIMES = [
  { value: "many", text: "Many people" },
  { value: "once", text: "Just one" },
] as const;

function NewLink({ onMade }: { onMade: (link: OwnPayLink) => void }) {
  const { skyjar, open } = useMember();
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [times, setTimes] = useState<"many" | "once">("many");
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const { form, attempt, problem, submit } = useForm({
    title: title.trim() === "" ? "Say what it is for. Whoever pays sees this." : null,
    amount: amount === "" ? null : problemWithAmount(amount),
  });

  async function make() {
    setBusy(true);
    setTrouble(null);
    try {
      await open();
      onMade(await skyjar.createLink({ title: title.trim(), usdc: amount === "" ? undefined : exactAmount(amount), once: times === "once" }));
    } catch (error) {
      setTrouble(explain(error, "The link was not made"));
      setBusy(false);
    }
  }

  return (
    <>
      <SheetHead title="New link" />
      <SheetBody>
        <form ref={form} noValidate onSubmit={submit(() => void make())} className="space-y-3">
          <TextField label="What it is for" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} placeholder="Logo design" problem={problem("title")} attempt={attempt} />
          <AmountField label="Amount" value={amount} onChange={setAmount} problem={problem("amount")} attempt={attempt} hint="Leave it empty to let people choose." />
          <Choice label="Who can pay" options={TIMES} value={times} onChange={setTimes} />
          {trouble ? <Alert {...trouble} /> : null}
          <div className="pt-2">
            <Button type="submit" className="w-full" busy={busy}>
              Make the link
            </Button>
          </div>
        </form>
      </SheetBody>
    </>
  );
}

function Share({ link, onClosed }: { link: OwnPayLink; onClosed?: () => void }) {
  const { skyjar } = useMember();
  const [open, setOpen] = useState(link.open);
  const [busy, setBusy] = useState(false);

  async function closeIt() {
    setBusy(true);
    try {
      await skyjar.closeLink(link.id);
      setOpen(false);
      onClosed?.();
      notify.success({ title: "The link is closed", note: `Nobody can pay for “${link.title}” any more.` });
    } catch (error) {
      notify.problem(explain(error, "The link is still open"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SheetHead title={link.title} />
      <SheetBody className="text-center">
        <Qr marked text={link.url} label={`Link to pay for ${link.title}`} />
        <p className="mt-5 text-[26px] font-medium tracking-tight tabular-nums">{link.usdc ? `${usdc(link.usdc)} USDC` : "Any amount"}</p>
        <p className="mt-0.5 break-all text-[14.5px] text-ash">{link.url.replace(/^https?:\/\//, "")}</p>
        {link.payments > 0 ? (
          <div className="mt-5">
            <Facts
              boxed
              rows={[
                { label: "Paid", value: link.payments === 1 ? "Once" : `${link.payments} times` },
                { label: "Brought in", value: `${usdc(link.total)} USDC` },
              ]}
            />
          </div>
        ) : null}
        {open ? (
          <div className="mt-6 space-y-2.5">
            <CopyButton text={link.url} label="Copy the link" look="solid" className="w-full" />
            <Button look="quiet" className="w-full" busy={busy} onClick={() => void closeIt()}>
              Close this link
            </Button>
            <p className="text-[14.5px]">
              <Outside href={link.url}>See what they see</Outside>
            </p>
          </div>
        ) : (
          <p className="mt-6 text-[15px] text-pewter">{link.once && link.payments > 0 ? "It was for one payment, and that has come in." : "It is closed, so nobody can pay it."}</p>
        )}
      </SheetBody>
    </>
  );
}
