// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { Face } from "@/components/app/ActionButton";

/** A form that asks the server for something: a price, an invoice, a link. No
 *  money moves, so there is no receipt. A problem shows under the button. */
export function AskForm({
  label,
  ask,
  disabled = false,
  variant = "solid",
  children,
}: {
  label: string;
  ask: () => Promise<void>;
  disabled?: boolean;
  variant?: "solid" | "ghost";
  children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await ask();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={(event) => void submit(event)}>
      {children}
      <button type="submit" disabled={disabled || busy} className={variant === "solid" ? "btn-solid" : "btn-ghost"}>
        <Face busy={busy} label={label} variant={variant} />
      </button>
      {problem ? (
        <p role="alert" className="text-[14px] leading-relaxed text-rose">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
