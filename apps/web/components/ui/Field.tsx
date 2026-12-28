// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useId, useRef } from "react";
import { Coin, Flag } from "@/components/ui/Brand";
import { Spinner } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { tidyAmount } from "@/lib/amount";

type Framed = {
  label: string;
  /** What is wrong with it. Takes the place of the hint. */
  problem?: string | null;
  hint?: React.ReactNode;
  /** What goes at the far end of the line under the field. */
  aside?: React.ReactNode;
  /** From useForm: the same problem twice shakes twice. */
  attempt?: number;
};

type Wiring = { id: string; "aria-invalid": boolean; "aria-describedby": string };

const SHAKE = [0, -7, 6, -4, 3, 0].map((x) => ({ transform: `translateX(${x}px)` }));

/** The box around an input, its name above it, and one line under it that says
 *  what is wrong, or what may help. */
function Frame({ label, problem, hint, aside, attempt = 0, children }: Framed & { children: (wiring: Wiring) => React.ReactNode }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const wrong = Boolean(problem);

  useEffect(() => {
    if (!wrong || attempt === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    box.current?.animate(SHAKE, { duration: 380, easing: "ease-out" });
  }, [wrong, attempt]);

  return (
    <div>
      <label htmlFor={id} className="block pb-2 text-[14px] font-medium text-smoke">
        {label}
      </label>
      <div
        ref={box}
        className={`flex items-center gap-3 rounded-field px-4 ring-1 ring-inset transition duration-200 ${
          wrong ? "bg-rose/[0.07] ring-rose/60" : "bg-white/[0.05] ring-white/[0.07] focus-within:bg-white/[0.08] focus-within:ring-white/40"
        }`}
      >
        {children({ id, "aria-invalid": wrong, "aria-describedby": `${id}-line` })}
      </div>
      <div className="flex min-h-7 items-start justify-between gap-4 pt-2 text-[13.5px] leading-5">
        <p id={`${id}-line`} aria-live="polite" className={`min-w-0 break-words ${wrong ? "text-rose" : "text-ash"}`}>
          <span key={problem ?? "hint"} className="block animate-appear">
            {problem ?? hint}
          </span>
        </p>
        {aside}
      </div>
    </div>
  );
}

const INPUT = "min-w-0 flex-1 bg-transparent text-paper outline-none placeholder:text-graphite";

/** One line of text. `before` and `after` sit inside the box with it. */
export function TextField({
  label,
  problem,
  hint,
  aside,
  attempt,
  before,
  after,
  className = "",
  ...input
}: Framed & { before?: React.ReactNode; after?: React.ReactNode } & React.ComponentPropsWithoutRef<"input">) {
  return (
    <Frame {...{ label, problem, hint, aside, attempt }}>
      {(wiring) => (
        <>
          {before}
          <input {...wiring} {...input} className={`h-[54px] text-[17px] font-medium ${INPUT} ${className}`} />
          {after}
        </>
      )}
    </Frame>
  );
}

/** Something long to paste. */
export function TextArea({ label, problem, hint, aside, attempt, className = "", ...area }: Framed & React.ComponentPropsWithoutRef<"textarea">) {
  return (
    <Frame {...{ label, problem, hint, aside, attempt }}>
      {(wiring) => <textarea {...wiring} {...area} className={`resize-none py-3.5 text-[16px] leading-6 ${INPUT} ${className}`} />}
    </Frame>
  );
}

const SIGNS: Record<string, React.ReactNode> = {
  USDC: <Coin of="USDC" />,
  sats: <Coin of="sats" />,
  naira: <Flag currency="NGN" className="h-[22px] w-[22px]" />,
};

/** Money, in digits big enough to read twice. */
export function AmountField({
  value,
  onChange,
  unit = "USDC",
  fixed = null,
  ...frame
}: Framed & {
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  /** An amount that somebody else has set. */
  fixed?: string | null;
}) {
  return (
    <Frame {...frame}>
      {(wiring) => (
        <>
          <input
            {...wiring}
            value={fixed ?? value}
            onChange={(event) => onChange(tidyAmount(event.target.value))}
            disabled={fixed !== null}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            className={`h-[76px] text-[40px] font-medium tabular-nums tracking-tight disabled:text-smoke ${INPUT}`}
          />
          <span className="flex items-center gap-2 text-[17px] font-medium text-ash">
            {SIGNS[unit]}
            {unit}
          </span>
        </>
      )}
    </Frame>
  );
}

/** The sign at the end of a field that is looked up while someone types. */
export function Finding({ looking, found }: { looking: boolean; found: boolean }) {
  if (looking) return <Spinner className="h-[18px] w-[18px] text-ash" />;
  if (!found) return null;
  return (
    <span className="grid h-6 w-6 shrink-0 animate-pop place-items-center rounded-pill bg-mint text-ink">
      <Icon name="check" className="h-4 w-4" />
    </span>
  );
}
