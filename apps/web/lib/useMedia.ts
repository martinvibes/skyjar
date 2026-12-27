// SPDX-License-Identifier: Apache-2.0

"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Whether a media query holds right now. False on the server. */
export function useMedia(query: string): boolean {
  const listen = useCallback(
    (changed: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", changed);
      return () => media.removeEventListener("change", changed);
    },
    [query],
  );
  return useSyncExternalStore(
    listen,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** The list of screens sits beside them. The same width as `seated` in tailwind.config.ts. */
export const useSeated = () => useMedia("(min-width: 1024px)");
