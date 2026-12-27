// SPDX-License-Identifier: Apache-2.0

"use client";

import { usePathname } from "next/navigation";

/** Lets each screen of the app come up softly (.page-enter in globals.css). */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <div key={usePathname()} className="page-enter">
      {children}
    </div>
  );
}
