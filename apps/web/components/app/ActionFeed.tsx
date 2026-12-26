// SPDX-License-Identifier: Apache-2.0

"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { SkyjarError } from "@skyjar/sdk";
import type { Action, ActionResult } from "@/lib/action";

// What happened to the last action, as a receipt in one place. It lives in the
// app layout, so it survives the re-render that often removes the form that
// started the action, and it follows the visitor from screen to screen.
//
// While the action runs, the receipt names it, says which step it is on and
// counts the seconds. Then it says how it ended, in that ending's colour: done
// (mint), with a link to each transaction; or refused (rose), with the rule
// that said no. A refused action moves no money, and the receipt says so; one
// that failed says itself what became of the money. A settled receipt drains
// away on its own; hovering it holds it.

type State = "pending" | "ok" | "refused" | "failed";

type Entry = {
  id: number;
  label: string;
  state: State;
  message: string;
  startedAt: number;
  /** Milliseconds from submit to the ledger's answer. */
  took?: number;
  links?: Array<{ label: string; href: string }>;
};

type Feed = {
  /** Runs an action and shows its progress and its ending. Resolves with how
   *  it ended, and never rejects. */
  run: (label: string, action: Action) => Promise<ActionResult>;
};

const FeedContext = createContext<Feed | null>(null);

export function useActionFeed(): Feed {
  const feed = useContext(FeedContext);
  if (!feed) throw new Error("useActionFeed must be used inside <ActionFeed>.");
  return feed;
}

const LOOK: Record<State, { heading: string; text: string; tint: string; bar: string; dwell: number }> = {
  pending: { heading: "Working on it", text: "text-amber", tint: "bg-amber/10 ring-amber/30", bar: "text-amber", dwell: 0 },
  ok: { heading: "Done", text: "text-mint", tint: "bg-mint/10 ring-mint/30", bar: "bg-mint", dwell: 9000 },
  refused: { heading: "Refused", text: "text-rose", tint: "bg-rose/10 ring-rose/30", bar: "bg-rose", dwell: 14000 },
  failed: { heading: "Didn't go through", text: "text-rose", tint: "bg-rose/10 ring-rose/30", bar: "bg-rose", dwell: 14000 },
};

/** Turns whatever was thrown into words. The API names the rule that refused a
 *  request (4xx); anything else is a fault. */
function asResult(error: unknown): ActionResult {
  if (error instanceof SkyjarError) {
    return { ok: false, refused: error.status >= 400 && error.status < 500, message: error.message };
  }
  return { ok: false, message: error instanceof Error ? error.message : "Something went wrong. Try again." };
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

function StateIcon({ state }: { state: State }) {
  if (state === "pending") {
    // Three blocks, written one after another.
    return (
      <span aria-hidden className="ledger-blocks flex items-end gap-[3px]">
        <span className="h-2 w-1.5 bg-amber" />
        <span className="h-3 w-1.5 bg-amber" />
        <span className="h-4 w-1.5 bg-amber" />
      </span>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden>
      {state === "ok" ? (
        <path className="draw-on" d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path className="draw-on" d="M7 7l10 10M17 7L7 17" strokeLinecap="round" />
      )}
    </svg>
  );
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);
  return <>{seconds(Math.max(0, now - since))}</>;
}

function Receipt({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const look = LOOK[entry.state];
  const pending = entry.state === "pending";
  const links = entry.links ?? [];

  return (
    <div className="receipt-enter group card pointer-events-auto w-full max-w-md overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.7)] sm:w-[27rem]">
      {/* Top track: a sweeping beam while the action runs, then a bar in
          the verdict's colour that drains until the receipt dismisses. */}
      <div className="h-[3px] bg-white/[0.06]">
        {pending ? (
          <div className={`beam h-full ${look.bar}`} />
        ) : (
          <div
            key={entry.state}
            className={`drain h-full ${look.bar}`}
            style={{ "--drain": `${look.dwell}ms` } as React.CSSProperties}
            onAnimationEnd={onClose}
          />
        )}
      </div>

      <div className="flex gap-4 px-5 pb-5 pt-4">
        <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-pill ring-1 ${look.tint} ${look.text}`}>
          <StateIcon state={entry.state} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <p className={`text-[12px] font-semibold uppercase tracking-[0.12em] ${look.text}`}>{look.heading}</p>
            <span className="flex items-center gap-3">
              <span className="font-mono text-[12px] tabular-nums text-ash">
                {pending ? <Elapsed since={entry.startedAt} /> : seconds(entry.took ?? 0)}
              </span>
              {pending ? null : (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="-m-1 p-1 text-ash transition hover:text-paper"
                >
                  <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                    <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" strokeLinecap="round" />
                  </svg>
                </button>
              )}
            </span>
          </div>

          <p className="mt-1.5 text-[15px] font-semibold text-paper">{entry.label}</p>
          <p className="mt-1 text-[14px] leading-relaxed text-smoke">
            {entry.message}
          </p>

          {entry.state === "refused" ? (
            <p className="mt-3 border-t border-white/[0.08] pt-3 text-[13px] text-pewter">No money moved.</p>
          ) : null}

          {links.length > 0 ? (
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-white/[0.08] pt-3 text-[13px]">
              {links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sky underline decoration-sky/40 underline-offset-4 transition hover:text-paper"
                >
                  {link.label} on the explorer
                </a>
              ))}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function ActionFeed({ children }: { children: React.ReactNode }) {
  const [entry, setEntry] = useState<Entry | null>(null);
  const nextId = useRef(0);

  const run = useCallback(async (label: string, action: Action) => {
    const id = ++nextId.current;
    const startedAt = Date.now();
    const update = (change: Partial<Entry>) =>
      setEntry((current) => (current?.id === id ? { ...current, ...change } : current));

    setEntry({ id, label, state: "pending", message: "Starting.", startedAt });
    let result: ActionResult;
    try {
      result = await action((message) => update({ message }));
    } catch (error) {
      result = asResult(error);
    }
    update({
      state: result.ok ? "ok" : result.refused ? "refused" : "failed",
      message: result.message,
      links: result.links,
      took: Date.now() - startedAt,
    });
    return result;
  }, []);

  const feed = useMemo(() => ({ run }), [run]);
  const close = useCallback(() => setEntry(null), []);

  return (
    <FeedContext.Provider value={feed}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-end sm:inset-x-auto sm:bottom-6 sm:right-6"
      >
        {entry ? <Receipt key={entry.id} entry={entry} onClose={close} /> : null}
      </div>
    </FeedContext.Provider>
  );
}
