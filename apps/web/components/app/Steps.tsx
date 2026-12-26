// SPDX-License-Identifier: Apache-2.0

import { Tag } from "@/components/Tag";

export type Step = {
  title: string;
  note: React.ReactNode;
  /** Whose move it is: "you", "the provider". */
  by?: string;
  /** How far along it is. Leave it out of a list that only explains.
   *  `stopped` is a step that went wrong, so the ones after it are about that. */
  state?: "done" | "now" | "later" | "stopped";
  /** What to press when it is this step's turn. */
  action?: React.ReactNode;
};

const SIGN = {
  done: <Tag tone="ok">Done</Tag>,
  now: <Tag tone="wait">Now</Tag>,
  later: <Tag>Waiting</Tag>,
  stopped: <Tag tone="stop">Stopped</Tag>,
};

/** A numbered list of what happens, in order. `narrow` is for half a page. */
export function Steps({ steps, narrow = false }: { steps: Step[]; narrow?: boolean }) {
  const columns = narrow ? "grid-cols-[1.75rem_1fr_auto]" : "sm:grid-cols-[2.25rem_1fr_13rem] sm:items-center";
  return (
    <ol className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
      {steps.map(({ title, note, by, state, action }, index) => (
        <li key={index} className={`grid gap-x-5 gap-y-3 py-5 ${columns}`} aria-current={state === "now" ? "step" : undefined}>
          <span className="label-data tabular-nums">{String(index + 1).padStart(2, "0")}</span>
          <div className="min-w-0">
            <p className={`text-[17px] font-medium ${state === "later" ? "text-ash" : "text-paper"}`}>{title}</p>
            <div className="mt-1 max-w-xl text-[13px] leading-relaxed text-pewter">{note}</div>
            {by ? <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ash">Done by {by}</p> : null}
          </div>
          <div className={narrow ? "" : "flex sm:justify-end"}>{action ?? (state ? SIGN[state] : null)}</div>
        </li>
      ))}
    </ol>
  );
}
