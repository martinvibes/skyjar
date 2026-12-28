// SPDX-License-Identifier: Apache-2.0

"use client";

import { dialled, operatorOf } from "@skyjar/sdk";
import { usePrice } from "@/components/money/usePrice";
import { useRecipient } from "@/components/money/useRecipient";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { AmountField, Finding, TextField } from "@/components/ui/Field";
import { OperatorLogo } from "@/components/ui/Operator";
import { useForm } from "@/components/ui/useForm";
import { naira } from "@/lib/format";

const AMOUNTS = [200, 500, 1_000, 2_000];
const LEAST = 50;
const MOST = 50_000;
const DIGITS = 11;
const EXAMPLE = "0803 123 4567";
/** Whose logo is there before anyone has typed. */
const MOST_COMMON = "MTN";

export type TopUp = { phone: string; ngn: string };

/** Which phone, and how much. */
export function AirtimeForm({ topUp, onTopUp, back }: { topUp: TopUp; onTopUp: (topUp: TopUp) => void; back?: () => void }) {
  const { phone, ngn } = topUp;
  const unfinished = isUnfinished(phone);
  const { found, problem: unknown, looking } = useRecipient(unfinished ? "" : phone);
  const { busy, trouble, ask, forget } = usePrice();
  const operator = found?.kind === "airtime" ? found.operator : null;
  const wrong = unknown || (found && !operator) ? "That is not a Nigerian mobile number." : null;

  const { form, attempt, problem, submit } = useForm({
    phone: phone.trim() === "" ? "Type the number to top up." : unfinished ? `That number is too short. It has ${DIGITS} digits.` : wrong,
    ngn: problemWithNaira(ngn),
  });

  function change(part: Partial<TopUp>) {
    forget();
    onTopUp({ ...topUp, ...part });
  }

  return (
    <form ref={form} noValidate onSubmit={submit(() => ask({ to: phone.trim(), ngn: Number(ngn) }, back))} className="space-y-3">
      <TextField
        label="Phone number"
        value={phone}
        onChange={(event) => change({ phone: event.target.value })}
        placeholder={EXAMPLE}
        inputMode="tel"
        autoComplete="off"
        problem={wrong ?? problem("phone")}
        attempt={attempt}
        hint={operator ? <span className="text-mint">{operator}</span> : "Any Nigerian mobile number."}
        before={<Whose phone={phone} />}
        aside={
          phone === "" ? (
            <button type="button" onClick={() => change({ phone: EXAMPLE })} className="shrink-0 font-semibold text-sky hover:underline">
              Use an example
            </button>
          ) : null
        }
        after={<Finding looking={looking} found={operator !== null} />}
      />
      <AmountField label="Airtime" unit="naira" value={ngn} onChange={(typed) => change({ ngn: typed.replace(/\D/g, "") })} problem={problem("ngn")} attempt={attempt} />
      <div className="grid grid-cols-4 gap-2 sm:flex">
        {AMOUNTS.map((amount) => (
          <Button key={amount} look="soft" size="sm" aria-pressed={ngn === String(amount)} className="!px-0 aria-pressed:bg-paper aria-pressed:text-ink sm:!px-4" onClick={() => change({ ngn: String(amount) })}>
            {naira(amount)}
          </Button>
        ))}
      </div>
      {trouble ? <Alert {...trouble} /> : null}
      <div className="pt-2">
        <Button type="submit" className="w-full" busy={busy}>
          See the price
        </Button>
      </div>
    </form>
  );
}

/** The first four digits say whose number it is, so the logo does not wait for the rest. */
function Whose({ phone }: { phone: string }) {
  const operator = operatorOf(phone) ?? MOST_COMMON;
  return <OperatorLogo key={operator} name={operator} className="-ml-1.5 h-[38px] w-[38px] animate-pop rounded-[11px]" />;
}

/** A number that starts well is not wrong yet, so nobody is told off while they type. */
function isUnfinished(phone: string): boolean {
  const { length } = dialled(phone);
  return length < DIGITS && (length < 4 || operatorOf(phone) !== null);
}

function problemWithNaira(ngn: string): string | null {
  if (ngn === "") return "Type an amount.";
  return Number(ngn) < LEAST || Number(ngn) > MOST ? `Between ${naira(LEAST)} and ${naira(MOST)} at a time.` : null;
}
