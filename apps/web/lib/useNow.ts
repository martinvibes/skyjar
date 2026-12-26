// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useState } from "react";

/** The time in milliseconds, once a second, while `ticking`. For countdowns. */
export function useNow(ticking = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return now;
}
