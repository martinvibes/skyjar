// SPDX-License-Identifier: Apache-2.0

"use client";

import { usePathname } from "next/navigation";
import { PLACES } from "@/lib/places";

// Shown while a screen loads: which one, a beam in its hue, and its shape in
// skeleton, so a switch never sits on the old screen.
export default function Loading() {
  const pathname = usePathname();
  const place = PLACES.find((p) => p.href === pathname);
  const hue = place?.hue ?? "#A78BFA";

  return (
    <div className="space-y-12" aria-busy="true">
      <div className="space-y-5">
        <p className="label-data flex items-center gap-2.5" style={{ color: hue }}>
          <span
            aria-hidden
            className="h-2 w-2 animate-pulse rounded-pill motion-reduce:animate-none"
            style={{ background: hue, boxShadow: `0 0 10px ${hue}` }}
          />
          Opening {place ? place.name.toLowerCase() : "the page"}
        </p>
        <div className="beam h-[2px] w-72 max-w-full bg-white/[0.06]" style={{ color: hue }} />
        <span className="skeleton h-16 w-80 max-w-full" />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="card h-80 lg:col-span-7" />
        <div className="card h-80 lg:col-span-5" />
      </div>
    </div>
  );
}
