// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { useActionFeed } from "@/components/app/ActionFeed";
import type { Action, ActionResult } from "@/lib/action";

type Look = {
  label: string;
  /** What the receipt calls it, when the button's own words are too short. */
  title?: string;
  variant?: "solid" | "ghost";
  disabled?: boolean;
  className?: string;
};

type Run = { action: Action; onDone?: (result: ActionResult) => void };

/** Runs one action at a time and reports it to the feed. */
function useAction(label: string, { action, onDone }: Run) {
  const feed = useActionFeed();
  const [busy, setBusy] = useState(false);
  async function start() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await feed.run(label, action);
      onDone?.(result);
    } finally {
      setBusy(false);
    }
  }
  return { busy, start };
}

/** A button's words, with a spinner before them while it works. */
export function Face({ busy, label, variant = "solid" }: { busy: boolean; label: string; variant?: "solid" | "ghost" }) {
  return (
    <>
      {busy ? (
        <span
          aria-hidden
          className={`h-3.5 w-3.5 animate-spin rounded-pill border ${
            variant === "solid" ? "border-ink/40 border-t-ink" : "border-white/30 border-t-paper"
          }`}
        />
      ) : null}
      {label}
    </>
  );
}

/** A button that runs an action. */
export function ActionButton({ label, title = label, variant = "solid", disabled = false, className = "", ...run }: Look & Run) {
  const { busy, start } = useAction(title, run);
  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={() => void start()}
      className={`${variant === "solid" ? "btn-solid" : "btn-ghost"} ${className}`}
    >
      <Face busy={busy} label={label} variant={variant} />
    </button>
  );
}

/** A form whose submit button runs an action. `children` are its inputs. */
export function ActionForm({
  label,
  title = label,
  variant = "solid",
  disabled = false,
  className = "",
  children,
  ...run
}: Look & Run & { children: React.ReactNode }) {
  const { busy, start } = useAction(title, run);
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        void start();
      }}
    >
      {children}
      <button type="submit" disabled={disabled || busy} className={variant === "solid" ? "btn-solid" : "btn-ghost"}>
        <Face busy={busy} label={label} variant={variant} />
      </button>
    </form>
  );
}
