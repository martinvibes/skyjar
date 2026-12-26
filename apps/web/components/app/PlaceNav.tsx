// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { PLACE_GROUPS, PLACES, VERIFY, YOU, type Place } from "@/lib/places";
import { useSession } from "@/components/session/SessionProvider";
import { shortAddress } from "@/lib/format";

const GLIDE = "duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";
const CAPTION_CLASS = "text-[10px] font-semibold uppercase tracking-[0.18em]";

/** Number keys switch screens: 1 to 8 down the list, and 0 for the visitor's
 *  own account. Typing in a form, or any chord with a modifier, is left alone.
 *  Mounted once, whichever way the list is laid out. */
export function PlaceKeys() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    for (const { href } of PLACES) router.prefetch(href);
  }, [router]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const href = PLACES.find((p) => p.key === event.key)?.href;
      if (href && href !== pathname) router.push(href);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pathname, router]);

  return null;
}

/** One place card: its disc in its own hue, and its name. The card of the open
 *  screen is lit in that hue and says what the screen is for. */
function PlaceCard({
  href,
  name,
  blurb,
  hue,
  hint,
  title,
  on,
  open = false,
  wide = false,
  children,
}: {
  href: string;
  name: string;
  blurb: string;
  hue: string;
  hint: string;
  title: string;
  on: boolean;
  /** An empty chair: dashed, and its blurb always shown. */
  open?: boolean;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const idle = open
    ? "border-dashed border-mint/40 bg-mint/[0.04] text-mint hover:border-mint/80 hover:text-paper"
    : "border-white/10 bg-white/[0.025] text-smoke hover:border-white/30 hover:text-paper";
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      aria-keyshortcuts={hint}
      title={title}
      className={`group relative flex shrink-0 items-center gap-2.5 border pl-2 pr-4 transition ${GLIDE} ${wide ? "h-10 w-full" : "h-12"} ${
        on ? "text-paper" : `${idle} ${wide ? "hover:translate-x-0.5" : "hover:-translate-y-0.5"}`
      }`}
      style={
        on
          ? {
              borderColor: `${hue}8C`,
              background: `linear-gradient(180deg, ${hue}2B, ${hue}0F)`,
              boxShadow: `0 0 28px ${hue}2E, inset 0 1px 0 ${hue}40`,
            }
          : undefined
      }
    >
      <span
        aria-hidden
        className={`grid shrink-0 place-items-center rounded-pill font-semibold transition ${GLIDE} ${wide ? "h-6 w-6 text-[11.5px]" : "h-8 w-8 text-[13px]"}`}
        style={
          on
            ? { background: hue, color: "#000000", boxShadow: `0 0 16px ${hue}99` }
            : { background: `${hue}1F`, color: hue, boxShadow: `inset 0 0 0 1px ${hue}59` }
        }
      >
        {children}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className={`truncate whitespace-nowrap text-[14px] font-medium ${wide ? "leading-4" : "leading-[18px]"}`}>{name}</span>
        <span
          className={`overflow-hidden whitespace-nowrap text-[11.5px] transition-all ${wide ? "leading-[14px]" : "leading-4"} ${GLIDE} ${
            on || open ? "max-h-4 max-w-[180px] opacity-100" : "max-h-0 max-w-0 opacity-0"
          } ${on ? "text-smoke" : "text-ash"}`}
        >
          {blurb}
        </span>
      </span>
      <span
        aria-hidden
        className={`absolute right-1.5 top-1 text-[9.5px] font-semibold leading-none tabular-nums ${on ? "text-paper/70" : "text-graphite group-hover:text-ash"}`}
      >
        {hint}
      </span>
    </Link>
  );
}

const STROKE = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Each screen's sign, drawn in the same line weight. */
function PlaceIcon({ id }: { id: Place["id"] }) {
  const path: Record<Place["id"], React.ReactNode> = {
    wallet: <path d="M4 7.5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zm0 0a2 2 0 0 1 2-2h10M16 13h.01" />,
    send: <path d="M7 17 17 7M9 7h8v8" />,
    airtime: <path d="M8.5 3h7a1.5 1.5 0 0 1 1.5 1.5v15a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19.5v-15A1.5 1.5 0 0 1 8.5 3zM11 18h2" />,
    receive: <path d="M17 7 7 17M15 17H7V9" />,
    links: <path d="M10 14a4 4 0 0 0 6 .4l2.6-2.6a4 4 0 0 0-5.7-5.7L11.6 7.4M14 10a4 4 0 0 0-6-.4l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.3-1.3" />,
    "cash-out": <path d="M4 10 12 5l8 5M6 10v7M10 10v7M14 10v7M18 10v7M4 19h16" />,
    provider: <path d="M12 3.5 19 6v5.5c0 4.2-2.8 7.2-7 9-4.2-1.8-7-4.8-7-9V6z" />,
    verify: <path d="M5 12.5 9.5 17 19 7.5" />,
    you: (
      <>
        <circle cx="12" cy="8" r="3.6" />
        <path d="M4.5 20c1.2-3.6 4-5.4 7.5-5.4s6.3 1.8 7.5 5.4" />
      </>
    ),
  };
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-[62%] w-[62%]" {...STROKE}>
      {path[id]}
    </svg>
  );
}

/** Every screen of the app as place cards, grouped by what the money is doing.
 *  One more seat is the visitor's own: open until they sign in, then theirs.
 *  The list runs down the side of a wide page (`column`) and along the top of
 *  a narrow one (`row`). */
export function PlaceNav({ layout = "row" }: { layout?: "row" | "column" }) {
  const pathname = usePathname();
  const account = useSession().member?.account;
  const row = useRef<HTMLDivElement>(null);
  const column = layout === "column";

  // On a narrow page, bring the open screen into view.
  useEffect(() => {
    const el = row.current;
    const current = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!el || !current || el.scrollWidth <= el.clientWidth) return;
    el.scrollTo({ left: current.offsetLeft - (el.clientWidth - current.offsetWidth) / 2, behavior: "smooth" });
  }, [pathname]);

  const groups = PLACE_GROUPS.map((group) => (
    <div key={group.label} role="group" aria-label={group.label} className="shrink-0">
      <p className={`${CAPTION_CLASS} text-graphite ${column ? "mb-1" : "mb-2"}`}>{group.label}</p>
      <div className={column ? "space-y-1" : "flex gap-1.5"}>
        {group.places.map((p) => (
          <PlaceCard
            key={p.id}
            href={p.href}
            name={p.name}
            blurb={p.blurb}
            hue={p.hue}
            hint={p.key}
            title={`${p.name}: ${p.blurb.toLowerCase()} · press ${p.key}`}
            on={p.href === pathname}
            wide={column}
          >
            <PlaceIcon id={p.id} />
          </PlaceCard>
        ))}
      </div>
    </div>
  ));

  const you = (
    <div role="group" aria-label="Your account" className={column ? "shrink-0" : "ml-auto shrink-0 border-l border-white/10 pl-5"}>
      <p className={`${CAPTION_CLASS} text-mint/80 ${column ? "mb-1" : "mb-2"}`}>{account ? "Signed in" : "Not signed in"}</p>
      <PlaceCard
        href={YOU.href}
        name={account?.name ?? "Sign in"}
        blurb={account ? shortAddress(account.address) : "Get your own wallet"}
        hue={YOU.hue}
        hint={YOU.key}
        title={account ? `Your account · press ${YOU.key}` : `Sign in and get a wallet only you control · press ${YOU.key}`}
        on={pathname === YOU.href}
        open={!account}
        wide={column}
      >
        <PlaceIcon id="you" />
      </PlaceCard>
    </div>
  );

  if (column) {
    return (
      <nav aria-label="Screens" className="space-y-3">
        {groups}
        {you}
      </nav>
    );
  }

  return (
    <nav aria-label="Screens" className="mx-auto max-w-[1280px] px-4 sm:px-6">
      <div ref={row} className="flex items-end gap-5 overflow-x-auto py-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {groups}
        {you}
      </div>
    </nav>
  );
}

/** Checking a payment, as a lens over every screen. */
export function VerifyLink({ wide = false }: { wide?: boolean }) {
  const on = usePathname() === VERIFY.href;
  return (
    <Link
      href={VERIFY.href}
      aria-current={on ? "page" : undefined}
      aria-keyshortcuts={VERIFY.key}
      title={`Look up any payment on the contract · press ${VERIFY.key}`}
      className={`group flex shrink-0 items-center gap-2 whitespace-nowrap rounded-pill border px-3.5 py-2 text-[13px] font-semibold uppercase tracking-[0.1em] transition ${GLIDE} ${
        wide ? "w-full justify-center" : ""
      } ${on ? "border-iris/60 bg-iris/15 text-paper" : "border-white/15 text-smoke hover:border-iris/50 hover:text-paper"}`}
      style={on ? { boxShadow: `0 0 22px ${VERIFY.hue}33` } : undefined}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className={`h-4 w-4 transition ${on ? "text-iris" : "text-ash group-hover:text-iris"}`}
        {...STROKE}
        strokeWidth={1.8}
      >
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4.5 4.5" />
      </svg>
      {VERIFY.name}
    </Link>
  );
}
