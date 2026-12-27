// SPDX-License-Identifier: Apache-2.0

import { useId } from "react";
import { DAWN, MARK_BOX, NIGHT } from "@/lib/mark";

/** The two halves of the mark, for use inside any <svg> with its box. `id`
 *  keeps the colours of two marks on one page apart. */
export function MarkHalves({ id }: { id: string }) {
  return (
    <>
      <defs>
        {[NIGHT, DAWN].map(({ from, to }, index) => (
          <linearGradient key={from} id={`${id}${index}`} gradientUnits="userSpaceOnUse" x1="32" y1="4" x2="32" y2="60">
            <stop stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        ))}
      </defs>
      <path d={NIGHT.path} fill={`url(#${id}0)`} />
      <path d={DAWN.path} fill={`url(#${id}1)`} />
    </>
  );
}

/** Skyjar mark: a kite split by a bolt. */
export function Logo({ className = "h-8 w-8" }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox={MARK_BOX} className={className} aria-hidden="true">
      <MarkHalves id={id} />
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
