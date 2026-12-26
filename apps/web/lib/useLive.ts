// SPDX-License-Identifier: Apache-2.0

"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Live<T> = {
  data: T | null;
  /** Why the last try failed. `data` still holds the last good answer. */
  problem: string | null;
  reload: () => Promise<void>;
};

/** Load something, and again every `everyMs` while the page is being looked at.
 *  `load` has to keep its identity between renders (useCallback, or defined
 *  outside). Pass null to wait. */
export function useLive<T>(load: (() => Promise<T>) | null, everyMs: number): Live<T> {
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef(load);
  latest.current = load;

  const reload = useCallback(async () => {
    if (!load) return;
    try {
      const next = await load();
      if (latest.current !== load) return;
      setData(next);
      setProblem(null);
    } catch (error) {
      if (latest.current === load) setProblem(error instanceof Error ? error.message : "Something went wrong.");
    }
  }, [load]);

  useEffect(() => {
    setData(null);
    void reload();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, everyMs);
    return () => clearInterval(timer);
  }, [reload, everyMs]);

  return { data, problem, reload };
}
