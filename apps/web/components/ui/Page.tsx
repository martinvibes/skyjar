// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/Icon";

// What the screens of the app are made of. Facts lie open on the page, between
// hairlines. Only what you act on gets a card.

/** A screen's name, one line about it, and what to do here first. */
export function PageHeader({ title, lede, hue, children }: { title: string; lede: React.ReactNode; hue: string; children?: React.ReactNode }) {
  return (
    <header className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
      <Glow hue={hue} />
      <div>
        <h1 className="text-[34px] font-medium leading-[1.1] tracking-[-0.03em] sm:text-[44px]">{title}</h1>
        <p className="mt-3 max-w-[34rem] text-[16.5px] leading-[26px] text-pewter">{lede}</p>
      </div>
      {children}
    </header>
  );
}

/** The light a screen stands in. */
export function Glow({ hue }: { hue: string }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute -left-40 -top-64 -z-10 h-[520px] w-[820px] max-w-[120vw]"
      style={{ background: `radial-gradient(closest-side, ${hue}17, transparent)` }}
    />
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`min-w-0 rounded-sheet bg-slate p-5 ring-1 ring-inset ring-white/[0.08] sm:p-7 ${className}`}>{children}</div>;
}

export function Section({ title, note, aside, children, className = "" }: { title: string; note?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 ${className}`}>
      <div className="flex items-end justify-between gap-6 pb-3">
        <div>
          <h2 className="text-[19px] font-semibold tracking-tight">{title}</h2>
          {note ? <p className="mt-1 max-w-[34rem] text-[14.5px] leading-[22px] text-ash">{note}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export type Fact = { label: string; value: React.ReactNode; note?: React.ReactNode };

/** What something is, line by line. `boxed` is for inside a sheet or a card. */
export function Facts({ rows, boxed = false }: { rows: Fact[]; boxed?: boolean }) {
  return (
    <dl className={`divide-y divide-white/[0.07] text-left ${boxed ? "rounded-[20px] bg-white/[0.04] px-4" : "border-y border-white/[0.07]"}`}>
      {rows.map(({ label, value, note }) => (
        <div key={label} className={`animate-appear ${boxed ? "py-3" : "py-4"}`}>
          <div className="flex items-baseline justify-between gap-6">
            <dt className={boxed ? "shrink-0 text-[14.5px] text-ash" : "text-[15.5px] text-paper"}>{label}</dt>
            <dd className={`min-w-0 text-right font-medium tabular-nums text-paper ${boxed ? "text-[14.5px]" : "text-[15.5px]"}`}>{value}</dd>
          </div>
          {note ? <p className="mt-1 max-w-[34rem] text-[14.5px] leading-[22px] text-ash">{note}</p> : null}
        </div>
      ))}
    </dl>
  );
}

type RowProps = {
  icon: IconName;
  hue?: string;
  title: string;
  note?: React.ReactNode;
  aside?: React.ReactNode;
};

const ROW = "group -mx-3 flex w-[calc(100%+24px)] items-center gap-4 rounded-field px-3 py-3 text-left transition duration-200 hover:bg-white/[0.05]";

function RowFace({ icon, hue = "#C4C4CA", title, note, aside }: RowProps) {
  return (
    <>
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-pill" style={{ color: hue, background: `${hue}1C` }}>
        <Icon name={icon} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-medium text-paper">{title}</span>
        {note ? <span className="mt-0.5 block text-[14px] leading-[20px] text-ash">{note}</span> : null}
      </span>
      {aside ?? <Icon name="next" className="h-[18px] w-[18px] text-graphite transition duration-200 group-hover:translate-x-0.5 group-hover:text-paper" />}
    </>
  );
}

/** A whole line to press. */
export function RowButton({ onClick, ...row }: RowProps & { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={ROW}>
      <RowFace {...row} />
    </button>
  );
}

export function RowLink({ href, onClick, ...row }: RowProps & { href: string; onClick?: () => void }) {
  return (
    <Link href={href} onClick={onClick} className={ROW}>
      <RowFace {...row} />
    </Link>
  );
}

/** Nothing here yet, and what would change that. */
export function Empty({ icon = "wallet", title, note, children }: { icon?: IconName; title: string; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="grid place-items-center rounded-sheet border border-dashed border-white/[0.12] px-6 py-10 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-pill bg-white/[0.06] text-smoke">
        <Icon name={icon} />
      </span>
      <p className="mt-4 text-[16.5px] font-medium">{title}</p>
      {note ? <p className="mt-1 max-w-sm text-[14.5px] leading-[22px] text-ash">{note}</p> : null}
      {children ? <div className="mt-5">{children}</div> : null}
    </div>
  );
}

/** Lines that are still on their way. */
export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy="true" className="space-y-6 py-3">
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex items-center gap-4">
          <span className="skeleton !h-11 !w-11 rounded-pill" />
          <span className="skeleton !h-4 !w-40 rounded-pill" />
          <span className="skeleton ml-auto !h-4 !w-16 rounded-pill" />
        </div>
      ))}
    </div>
  );
}

/** A way out of the site, to somewhere that says the same. */
export function Outside({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-sky underline-offset-4 hover:underline">
      {children}
      <Icon name="open" className="h-4 w-4" />
    </a>
  );
}
