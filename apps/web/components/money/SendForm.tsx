// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import type { Recipient } from "@skyjar/sdk";
import type { Draft } from "@/components/flows/flows";
import { useFlows } from "@/components/flows/FlowsProvider";
import { usePrice } from "@/components/money/usePrice";
import { useRecipient } from "@/components/money/useRecipient";
import { useMoney } from "@/components/session/MoneyProvider";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { AmountField, Finding, TextField } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { useForm } from "@/components/ui/useForm";
import { exactAmount, problemWithAmount, tooMuch } from "@/lib/amount";
import { sats, usdc, usdcOf, whoIs } from "@/lib/format";
import { useStatus } from "@/lib/useStatus";

const HOW: Record<Recipient["kind"], string> = {
  lightning: "over Lightning",
  usdc: "straight in USDC, no fee",
  airtime: "a phone number",
};

/** Who to pay and how much. It works before anyone has signed in, and leads to the price. */
export function SendForm({ draft, onDraft, back }: { draft: Draft; onDraft: (draft: Draft) => void; back?: () => void }) {
  const { to, amount, note, drill } = draft;
  const { open } = useFlows();
  const { balance } = useMoney();
  const { data: status } = useStatus();
  const { found, problem: unknown, looking } = useRecipient(to);
  const { busy, trouble, ask, forget } = usePrice();
  const [noting, setNoting] = useState(note !== "");
  const fixed = fixedAmount(found);
  const limits = { most: status?.maxPayment, balance };

  const { form, attempt, problem, submit } = useForm({
    to: to.trim() === "" ? "Say who to pay." : found?.kind === "airtime" ? "Phones are topped up with airtime." : unknown,
    // While someone is looked up, nobody knows yet if the amount is up to the payer.
    amount: fixed || (looking && amount === "") ? null : problemWithAmount(amount, limits),
  });

  function change(part: Partial<Draft>) {
    forget();
    onDraft({ ...draft, ...part });
  }

  const send = () =>
    ask(
      { to: to.trim(), usdc: fixed || amount === "" ? undefined : exactAmount(amount), note: note.trim() || undefined, drill: drill || undefined },
      back,
    );

  return (
    <form ref={form} noValidate onSubmit={submit(send)} className="space-y-3">
      <TextField
        label="To"
        value={to}
        onChange={(event) => change({ to: event.target.value })}
        placeholder="Invoice, address or name"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        problem={unknown ?? problem("to")}
        attempt={attempt}
        hint={
          found ? (
            <span className="text-mint">
              {whoIs(found.label)}, {HOW[found.kind]}
            </span>
          ) : (
            "A Lightning or Stellar address, an invoice, a $cashtag or a Skyjar name."
          )
        }
        aside={
          found?.kind === "airtime" ? (
            <button type="button" onClick={() => open("airtime", { phone: to.trim() })} className="shrink-0 font-semibold text-sky hover:underline">
              Buy airtime
            </button>
          ) : null
        }
        after={<Finding looking={looking} found={found !== null} />}
      />
      <AmountField
        label="They get"
        value={amount}
        onChange={(amount) => change({ amount })}
        fixed={fixed?.amount}
        unit={fixed?.unit}
        problem={problem("amount") ?? (fixed ? null : tooMuch(amount, limits))}
        attempt={attempt}
        hint={fixed ? "The invoice says how much." : null}
        aside={balance === null ? null : <span className="shrink-0 tabular-nums text-ash">You have {usdcOf(balance)}</span>}
      />
      {noting ? (
        <TextField label="Note" value={note} onChange={(event) => change({ note: event.target.value })} maxLength={140} placeholder="What it is for" autoFocus={note === ""} />
      ) : null}
      {drill ? (
        <Alert tone="info" title="The provider will do nothing" note="It takes this payment and ignores you, so you can see what the contract does about it. It takes about 75 seconds.">
          <Button look="soft" size="sm" onClick={() => change({ drill: false })}>
            Make it a normal payment
          </Button>
        </Alert>
      ) : null}
      {trouble ? <Alert {...trouble} /> : null}
      <div className="flex gap-2.5 pt-2">
        {noting ? null : (
          <Button look="soft" onClick={() => setNoting(true)}>
            <Icon name="plus" className="h-[18px] w-[18px]" />
            Note
          </Button>
        )}
        <Button type="submit" className="flex-1" busy={busy}>
          See the price
        </Button>
      </div>
    </form>
  );
}

/** Some recipients say how much. Then it is not up to the payer. */
function fixedAmount(found: Recipient | null): { amount: string; unit: string } | null {
  if (found?.usdc) return { amount: usdc(found.usdc), unit: "USDC" };
  return found?.msat ? { amount: sats(found.msat), unit: "sats" } : null;
}
