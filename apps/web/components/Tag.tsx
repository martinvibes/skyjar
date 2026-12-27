// SPDX-License-Identifier: Apache-2.0

// A status in one or two words, shared by the app and the docs.

/** What a status means, and so its colour. `wait` is live: it pulses. */
export type Tone = "neutral" | "ok" | "wait" | "stop" | "info" | "private";

const TONES: Record<Tone, string> = {
  neutral: "bg-white/[0.08] text-smoke",
  ok: "bg-mint/[0.13] text-mint",
  wait: "bg-amber/[0.13] text-amber",
  stop: "bg-rose/[0.13] text-rose",
  info: "bg-sky/[0.13] text-sky",
  private: "bg-iris/[0.13] text-iris",
};

export function Tag({ children, tone = "neutral" }: { children: React.ReactNode; tone?: Tone }) {
  return (
    <span className={`inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-pill px-2.5 py-1 text-[13px] font-medium leading-4 ${TONES[tone]}`}>
      {tone === "wait" ? <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-pill bg-amber motion-reduce:animate-none" /> : null}
      {children}
    </span>
  );
}
