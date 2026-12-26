// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useState } from "react";
import { Scrim } from "@/components/Scrim";
import { prefersReducedMotion, useInView } from "@/lib/useInView";

// The band that carries the thesis: one 10 dollar payment, set enormous and
// assembled on scroll. On fine pointers each term is live: hovering one dims
// the others and lights the party it goes to.

type Part = "payee" | "provider" | "skyjar";

const PARTS: Array<{ id: Part; term: string; share: number; name: string; hue: string; body: string }> = [
  {
    id: "payee",
    hue: "#3DDC97",
    term: "10.00",
    share: 10 / 10.05,
    name: "The person you pay",
    body: "They get bitcoin in the Lightning wallet they already use. They don't sign up for anything, and they never have to hear the word Stellar.",
  },
  {
    id: "provider",
    hue: "#FFAC2E",
    term: "0.05",
    share: 0.05 / 10.05,
    name: "The provider",
    body: "Pays the invoice first, from its own bitcoin, for a 0.5% fee. It can only collect your dollars by showing the receipt.",
  },
  {
    id: "skyjar",
    hue: "#5AC8FA",
    term: "0",
    share: 0,
    name: "Us",
    body: "The contract holds the money while the payment is on its way. It has no admin key, so we can't take any of it, freeze it or change the rules.",
  },
];

// A party's share of the payment as a wedge inside the payment's ring. A share
// too small to see as a wedge is drawn as a single line at its true position.
function ShareGlyph({ share, hue }: { share: number; hue: string }) {
  const angle = 2 * Math.PI * share;
  const x = 24 + 17 * Math.sin(angle);
  const y = 24 - 17 * Math.cos(angle);
  const largeArc = share > 0.5 ? 1 : 0;
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden>
      <circle cx="24" cy="24" r="17" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1" />
      {share > 0.02 ? (
        <path d={`M24 24 L24 7 A17 17 0 ${largeArc} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`} fill={hue} />
      ) : share > 0 ? (
        <path d="M24 24 V7" stroke={hue} strokeWidth="1.75" />
      ) : null}
    </svg>
  );
}

export function MoneyBand() {
  const { ref, inView } = useInView<HTMLDivElement>(0.35);
  const [armed, setArmed] = useState(false);
  const [active, setActive] = useState<Part | null>(null);

  useEffect(() => {
    if (!prefersReducedMotion()) setArmed(true);
  }, []);

  const hidden = armed && !inView;
  const part = (extra: string) =>
    `inline-block transition-all duration-700 ease-out ${hidden ? extra : "translate-x-0 opacity-100"}`;
  const style = (delay: number) => ({ transitionDelay: `${delay}ms` });
  const operator = (symbol: string, delay: number) => (
    <span className={`${part("opacity-0")} text-graphite`} style={style(delay)}>
      {symbol}
    </span>
  );
  const term = (id: Part, enter: string, delay: number) => {
    const own = PARTS.find((p) => p.id === id)!;
    return (
      <span
        className={`${part(enter)} cursor-default transition-opacity duration-300 ${active && active !== id ? "opacity-30" : "opacity-100"}`}
        style={{ ...style(delay), color: own.hue }}
        onPointerEnter={() => setActive(id)}
        onPointerLeave={() => setActive(null)}
      >
        {own.term}
      </span>
    );
  };

  return (
    <section
      id="the-money"
      data-chapter="split"
      data-chapter-label="The money"
      className="relative overflow-hidden bg-transparent text-paper"
    >
      <Scrim side="bottom" />
      <div ref={ref} className="relative mx-auto max-w-[1280px] px-6 py-24 sm:px-16 sm:py-28">
        <p className="text-center font-normal leading-none tracking-tight tabular-nums text-[clamp(1.9rem,6.6vw,6.75rem)]">
          {term("payee", "-translate-x-12 opacity-0", 0)} {operator("+", 200)} {term("provider", "opacity-0", 300)}{" "}
          {operator("+", 400)} {term("skyjar", "translate-x-12 opacity-0", 0)} {operator("=", 550)}{" "}
          <span
            className={`${part("opacity-0")} ${active ? "opacity-30" : ""} transition-opacity duration-300`}
            style={style(700)}
          >
            10.05
          </span>
        </p>
        <p
          className={`mt-6 text-center text-sm font-medium uppercase tracking-[0.2em] text-ash transition-all duration-700 ${
            hidden ? "translate-y-2 opacity-0" : "translate-y-0 opacity-100"
          }`}
          style={style(850)}
        >
          Where a 10 dollar payment goes. All 10.05 stays locked until the receipt arrives, or comes back to you
        </p>

        <div className="mt-16 grid border-t border-white/15 sm:mt-20 sm:grid-cols-3">
          {PARTS.map((p, i) => (
            <div
              key={p.id}
              onPointerEnter={() => setActive(p.id)}
              onPointerLeave={() => setActive(null)}
              className={`border-t border-white/15 py-8 transition-opacity duration-300 sm:border-t-0 sm:px-10 ${
                i < PARTS.length - 1 ? "sm:border-r sm:border-white/15" : ""
              } ${i === 0 ? "sm:pl-0" : ""} ${active && active !== p.id ? "opacity-40" : "opacity-100"}`}
            >
              <div className="flex items-center justify-between">
                <ShareGlyph share={p.share} hue={p.hue} />
                <span
                  className="rounded-pill border px-3 py-1 font-mono text-[13px] font-semibold tracking-[0.12em]"
                  style={{ color: p.hue, borderColor: `${p.hue}66`, background: `${p.hue}14` }}
                >
                  {p.term} USDC
                </span>
              </div>
              <h3 className="mt-6 text-2xl font-medium tracking-tight sm:text-3xl">{p.name}</h3>
              <p className="mt-4 max-w-sm text-lg leading-relaxed text-smoke">{p.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
