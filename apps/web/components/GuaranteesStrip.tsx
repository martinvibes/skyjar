// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useState } from "react";
import { KickerWipe } from "@/components/KickerWipe";
import { WordReveal } from "@/components/WordReveal";
import { prefersReducedMotion, useInView } from "@/lib/useInView";

const GUARANTEES = [
  {
    index: "01",
    title: "The provider can't keep your money",
    body: <>Your dollars wait in the contract. The provider gets them by showing the receipt for a paid invoice, and there is no other way to ask.</>,
  },
  {
    index: "02",
    title: "Nobody can change the rules",
    body: (
      <>
        The contract has no admin and can&rsquo;t be upgraded. The code that was deployed is the
        code that runs, for us as much as for you.
      </>
    ),
  },
  {
    index: "03",
    title: "A theft leaves proof",
    body: <>If a provider keeps a Lightning payment that was meant for you, the payer&rsquo;s receipt proves it. It opens the lock with your dollars, or gets you what you were owed plus 10% from the provider&rsquo;s deposit.</>,
  },
  {
    index: "04",
    title: "Every claim is a test",
    body: <>Each rule here has a test in the open-source repo, and the app has a button that makes a provider cheat so you can watch it lose.</>,
  },
];

// One guarantee, ticking on as it crosses the viewport: the numeral brightens,
// the marker dot swells, the title lifts to full paper. Rows stay lit once
// passed, so scrolling the strip reads as working down a checklist.
function GuaranteeRow({
  guarantee,
  index,
  stripHidden,
}: {
  guarantee: (typeof GUARANTEES)[number];
  index: number;
  stripHidden: boolean;
}) {
  const { ref, inView } = useInView<HTMLDivElement>(0.6);
  const lit = inView && !stripHidden;

  return (
    <div
      ref={ref}
      className="relative grid gap-4 border-b border-white/10 py-8 sm:grid-cols-[8rem_1fr] sm:items-center sm:py-10"
    >
      <span
        aria-hidden
        className="absolute -left-[2.15rem] top-10 sm:-left-[3.7rem] sm:top-1/2 sm:-translate-y-1/2"
      >
        <span
          className={`block h-2 w-2 transition-all duration-500 ${
            lit ? "bg-mint shadow-[0_0_12px_rgba(61,220,151,0.9)]" : "bg-paper"
          }`}
          style={
            stripHidden
              ? { opacity: 0, transform: "scale(0)" }
              : {
                  opacity: 1,
                  transform: lit ? "scale(1.5)" : "scale(1)",
                  transitionDelay: `${index * 120}ms`,
                }
          }
        />
      </span>
      <span
        className={`text-6xl font-normal leading-none transition-colors duration-700 sm:text-7xl ${
          lit ? "text-mint/60" : "text-white/15"
        }`}
      >
        {guarantee.index}
      </span>
      <div>
        <h3
          className={`text-2xl font-medium tracking-tight transition-colors duration-700 sm:text-3xl ${
            lit ? "text-paper" : "text-smoke"
          }`}
        >
          {guarantee.title}
        </h3>
        <p className="mt-2 max-w-2xl text-lg leading-relaxed text-smoke">{guarantee.body}</p>
      </div>
    </div>
  );
}

export function GuaranteesStrip() {
  const { ref, inView } = useInView<HTMLDivElement>(0.15);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!prefersReducedMotion()) setArmed(true);
  }, []);

  const hidden = armed && !inView;

  return (
    <section className="relative bg-transparent">
      <div className="mx-auto max-w-[1280px] px-6 py-20 sm:px-16 sm:py-24">
        <KickerWipe className="label-data">Design / Guarantees</KickerWipe>
        <h2 className="mt-5 max-w-3xl text-5xl font-medium tracking-tight sm:text-6xl lg:text-7xl">
          <WordReveal brightWords={[3]}>Built into the contract</WordReveal>
        </h2>

        <div ref={ref} className="relative mt-14 pl-8 sm:pl-14">
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 w-px origin-top bg-white/20 transition-transform duration-[1500ms] ease-out"
            style={{ transform: hidden ? "scaleY(0)" : "scaleY(1)" }}
          />

          {GUARANTEES.map((guarantee, index) => (
            <GuaranteeRow
              key={guarantee.index}
              guarantee={guarantee}
              index={index}
              stripHidden={hidden}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
