// SPDX-License-Identifier: Apache-2.0

import { useId } from "react";
import { DAWN, MARK_BOX, NIGHT } from "@/lib/mark";

/** One half of the mark, for use inside any <svg> with its box. `id` keeps its
 *  colours apart from every other gradient on the page. */
export function MarkHalf({ half: { path, from, to }, id }: { half: typeof NIGHT; id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="32" y1="4" x2="32" y2="60">
          <stop stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
      </defs>
      <path d={path} fill={`url(#${id})`} />
    </>
  );
}

/** Skyjar mark: a kite split by a bolt. */
export function Logo({ className = "h-8 w-8" }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox={MARK_BOX} className={className} aria-hidden="true">
      <MarkHalf half={NIGHT} id={`${id}night`} />
      <MarkHalf half={DAWN} id={`${id}dawn`} />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-1.5 ${className}`}>
      <Logo />
      <span className="text-[19px] font-semibold tracking-[-0.02em]">skyjar</span>
    </span>
  );
}
