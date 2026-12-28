// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { StepNumeral } from "@/components/StepNumeral";
import { HeroBackground } from "@/components/HeroBackground";
import { HeroExit } from "@/components/HeroExit";
import { Parallax } from "@/components/Parallax";
import { Scrim } from "@/components/Scrim";
import type { ExitSequence } from "@/lib/heroExit";
import { MoneyBand } from "@/components/MoneyBand";
import { Reveal } from "@/components/Reveal";
import { CountUp } from "@/components/CountUp";
import { StepDiagram } from "@/components/StepDiagrams";
import { PinnedSteps } from "@/components/PinnedSteps";
import { AudienceCards } from "@/components/AudienceCards";
import { GuaranteesStrip } from "@/components/GuaranteesStrip";
import { Spotlight } from "@/components/Spotlight";
import { TickerBand } from "@/components/TickerBand";
import { WordReveal } from "@/components/WordReveal";
import { APP_HOME } from "@/lib/places";
import { SITE } from "@/lib/site";

// Every rule stated on this page has a test in contracts/skyjar/src/test.

const STEPS = [
  {
    n: "01",
    title: "Lock the dollars",
    kicker: "Stellar / Your USDC",
    hue: "#3DDC97",
    body: (
      <>
        Your USDC goes into a contract, not to the company making the payment. The contract reads
        the Lightning invoice itself: how much, until when, and who signed it.
      </>
    ),
    band: "ink" as const,
  },
  {
    n: "02",
    title: "Pay the invoice",
    kicker: "Lightning / Their bitcoin",
    hue: "#FFAC2E",
    body: (
      <>
        A provider pays the invoice from its own bitcoin. Paying it reveals a secret number that
        only a paid invoice gives up. That number is the receipt.
      </>
    ),
    band: "carbon" as const,
  },
  {
    n: "03",
    title: "Show the receipt",
    kicker: "Stellar / Settled",
    hue: "#A78BFA",
    body: (
      <>
        The contract checks the receipt and pays the provider. If it never comes, you take your
        dollars back, plus the money the provider put up as a promise.
      </>
    ),
    band: "ink" as const,
  },
];

// How the hero stands down. Read in order, the windows are the argument: the
// cue is spent the instant the reader scrolls, the action has already been
// offered, the lede has been read, and the statement is the last thing to
// leave — it is still dissolving as the money band arrives underneath it.
// Opacity and a few pixels of travel only. No blur: the headline is
// background-clip text, and blurring it reads as a rendering fault rather than
// as depth.
const HERO_EXIT: ExitSequence = {
  cue: { at: 0.0, span: 0.22, shift: 10 },
  actions: { at: 0.18, span: 0.34, shift: 12 },
  lede: { at: 0.3, span: 0.34, shift: 14 },
  headline: { at: 0.55, span: 0.45, shift: 18 },
};

// Design facts, stated as oversized numerals. Each is a rule of the deployed
// contract; none is a market metric.
const FACTS = [
  { value: "00", label: "Admin keys", note: "Nobody can change the rules or move your money", hue: "#3DDC97" },
  { value: "01", label: "Receipt, two networks", note: "The one Lightning gives up unlocks the dollars", hue: "#FFAC2E" },
  { value: "10", label: "Percent extra if cheated", note: "Paid to you from the provider's deposit", hue: "#A78BFA" },
  { value: "07", label: "Days' notice to leave", note: "A provider can't pull its deposit and run", hue: "#5AC8FA" },
];

export default function LandingPage() {
  return (
    <>
      {/* The page is one payment, start to settled. The sections carrying
          data-chapter are its stops, measured by the conductor into a single
          normalised tau: 0 at the start, 1 once settled. Order is document
          order and matches lib/world/chapters.ts.

            start     hero          one payment, whole
            split     the money     where each part of it goes
            mechanism how it works  the invoice is paid, the receipt comes back
            people    who it's for  the two sides of a payment
            settled   overview      the rules it settled under

          Hero: the world is the backdrop. Chapter 0's establishing shot of the
          instrument is what sits behind the headline, held off it by a scrim. */}
      <section
        data-chapter="start"
        className="relative flex min-h-screen flex-col justify-center overflow-hidden bg-transparent"
      >
        <HeroBackground />
        <HeroExit sequence={HERO_EXIT}>
          <Parallax speed={0.12} className="relative mx-auto w-full max-w-[1280px] px-6 sm:px-16">
            <p
              data-exit="lede"
              className="mb-8 inline-flex items-center gap-2.5 rounded-pill border border-mint/30 bg-mint/[0.08] px-3.5 py-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-mint"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-pill bg-mint shadow-[0_0_8px_rgba(61,220,151,0.8)] motion-reduce:animate-none" />
              Running on Stellar testnet
            </p>
            <h1
              data-exit="headline"
              className="hero-shimmer weight-book max-w-4xl text-5xl font-extralight leading-[1.02] tracking-tight sm:text-7xl lg:text-8xl"
            >
              Pay anyone on Lightning. Get paid in dollars.
            </h1>
            <p data-exit="lede" className="weight-book mt-8 max-w-xl text-lg font-extralight leading-relaxed text-smoke sm:text-xl">
              Send Stellar USDC to any Lightning invoice or address, and take Lightning payments as
              USDC. A contract holds the money until there is proof of payment.
            </p>
            <div
              data-exit="actions"
              className="mt-10 flex flex-col items-start gap-5 sm:flex-row sm:items-center"
            >
              <Link
                href={APP_HOME}
                className="rounded-pill bg-paper px-7 py-3 text-[13px] font-semibold uppercase tracking-[0.12em] text-ink transition hover:bg-smoke"
              >
                Open App
              </Link>
              <a
                href={SITE.film}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2.5 rounded-pill border border-white/25 px-6 py-3 text-[13px] font-semibold uppercase tracking-[0.12em] text-paper transition hover:border-white/60 hover:bg-white/5"
              >
                <svg aria-hidden viewBox="0 0 10 12" className="h-3 w-2.5 fill-amber">
                  <path d="M0 0L10 6L0 12Z" />
                </svg>
                Watch the film
              </a>
              <span className="font-mono text-sm tracking-[0.2em] text-pewter">
                Stellar USDC ⇄ Bitcoin <span className="text-amber">Lightning</span>
              </span>
            </div>
          </Parallax>
          <div
            data-exit="cue"
            className="absolute bottom-8 left-6 flex items-center gap-3 sm:left-16"
          >
            <span className="label-data">Scroll</span>
            <span className="h-px w-10 bg-ash" />
          </div>
        </HeroExit>
      </section>

      {/* Where the money goes: the thesis, set enormous over the split itself,
          with each party linked to its term on hover. */}
      <MoneyBand />

      {/* How it works. Desktop: the band pins and one scene morphs through the
          three moments in place (PinnedSteps). Mobile and reduced motion: the
          editorial stacked bands, each with its own animated diagram. */}
      <section id="how-it-works" data-chapter="mechanism" data-chapter-label="How it works">
        <div className="steps-pinned hidden lg:block">
          <PinnedSteps steps={STEPS.map(({ n, title, kicker, hue, body }) => ({ n, title, kicker, hue, body }))} />
        </div>
        <div className="steps-stacked lg:hidden">
        {STEPS.map((step) => (
          <div
            key={step.n}
            className={step.band === "carbon" ? "bg-carbon" : "bg-ink"}
          >
            <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-6 py-20 sm:px-16 lg:grid-cols-2">
              <div>
                <StepNumeral>{step.n}</StepNumeral>
                <Reveal>
                  <h2 className="mt-6 text-4xl font-medium tracking-tight sm:text-5xl">{step.title}</h2>
                  <p className="mt-3 label-data" style={{ color: step.hue }}>
                    {step.kicker}
                  </p>
                  <p className="mt-6 max-w-xl text-lg leading-relaxed text-smoke">{step.body}</p>
                </Reveal>
              </div>
              <div className="flex justify-center lg:justify-end">
                <StepDiagram n={step.n} />
              </div>
            </div>
          </div>
        ))}
        </div>
      </section>

      <TickerBand />
      <AudienceCards />
      <GuaranteesStrip />

      {/* Overview: design facts as numerals in an enclosed panel, not invented
          market metrics. */}
      <section data-chapter="settled" className="relative bg-transparent">
        <Scrim side="bottom" />
        <div className="hairline" />
        <div className="relative mx-auto max-w-[1280px] px-6 py-20 sm:px-16">
          <div className="flex items-center justify-between">
            <h2 className="text-4xl font-medium tracking-tight sm:text-5xl">
              <WordReveal brightWords={[1]}>The rules</WordReveal>
            </h2>
            <span className="label-data">Stellar testnet</span>
          </div>
          <div className="mt-12 grid grid-cols-2 border border-white/10 lg:grid-cols-4">
            {FACTS.map((fact, i) => (
              <Spotlight
                key={fact.label}
                className={`p-8 ${i < FACTS.length - 1 ? "border-b border-white/10 lg:border-b-0 lg:border-r" : ""} ${
                  i < 2 ? "border-b lg:border-b-0" : ""
                }`}
              >
                <span
                  aria-hidden
                  className="absolute inset-x-0 top-0 h-[2px]"
                  style={{ background: `linear-gradient(90deg, ${fact.hue}, transparent)` }}
                />
                <p className="text-5xl font-medium tabular-nums tracking-tight text-paper sm:text-6xl">
                  <CountUp value={fact.value} />
                </p>
                <p className="mt-4 label-data" style={{ color: fact.hue }}>
                  {fact.label}
                </p>
                <p className="mt-1 text-[15px] text-pewter">{fact.note}</p>
              </Spotlight>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
