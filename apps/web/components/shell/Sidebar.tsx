// SPDX-License-Identifier: Apache-2.0

"use client";

import { usePathname } from "next/navigation";
import { Wordmark } from "@/components/Logo";
import { ReadyLink } from "@/components/ReadyLink";
import { useFlows } from "@/components/flows/FlowsProvider";
import { AccountChip } from "@/components/shell/AccountChip";
import { Icon } from "@/components/ui/Icon";
import { MONEY, PROOF, type Place } from "@/lib/places";

/** One line, and the space between the two lists, in pixels. */
const LINE = 42;
const GAP = 22;

const LINES = [...MONEY, ...PROOF];
const topOf = (index: number) => index * LINE + (index < MONEY.length ? 0 : GAP);

/** The screens, down the side of a wide window. One light glides to whichever is open. */
export function Sidebar() {
  const pathname = usePathname();
  const { open } = useFlows();
  const at = LINES.findIndex(({ href }) => href === pathname);

  return (
    <aside className="sticky top-0 z-30 hidden h-screen flex-col overflow-y-auto border-r border-white/[0.06] px-3 pb-3 [scrollbar-width:none] seated:flex [&::-webkit-scrollbar]:hidden">
      <ReadyLink href="/" aria-label="Skyjar, the home page" className="flex h-[84px] shrink-0 items-center px-3">
        <Wordmark />
      </ReadyLink>
      <nav aria-label="Screens" className="relative shrink-0" style={{ height: topOf(LINES.length) }}>
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-10 rounded-[13px] bg-white/[0.08] transition duration-[420ms] ease-glide motion-reduce:transition-none"
          style={{ transform: `translateY(${topOf(Math.max(at, 0))}px)`, opacity: at < 0 ? 0 : 1 }}
        />
        {LINES.map((place, index) => (
          <Line key={place.id} place={place} on={index === at} top={topOf(index)} />
        ))}
      </nav>
      <div className="mt-auto space-y-1.5 pt-6">
        <button
          type="button"
          onClick={() => open("network")}
          className="flex h-10 w-full items-center gap-2.5 rounded-[13px] px-3 text-[14px] text-ash transition duration-200 hover:bg-white/[0.05] hover:text-paper"
        >
          <span aria-hidden className="mx-1.5 h-2 w-2 rounded-pill bg-amber" />
          Test network
        </button>
        <AccountChip />
      </div>
    </aside>
  );
}

function Line({ place: { href, name, icon, hue, key, soon }, on, top }: { place: Place; on: boolean; top: number }) {
  return (
    <ReadyLink
      href={href}
      aria-current={on ? "page" : undefined}
      aria-keyshortcuts={key}
      className={`absolute inset-x-0 flex h-10 items-center gap-3 rounded-[13px] px-3 text-[15px] transition-colors duration-200 ${on ? "font-medium text-paper" : "text-pewter hover:text-paper"}`}
      style={{ top }}
    >
      <span className="transition-colors duration-300" style={{ color: on ? hue : undefined }}>
        <Icon name={icon} />
      </span>
      {name}
      {soon ? <span className="ml-auto text-[13px] font-normal text-graphite">soon</span> : null}
    </ReadyLink>
  );
}
