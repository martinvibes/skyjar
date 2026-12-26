// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useState } from "react";
import type { Recipient } from "@skyjar/sdk";
import { visitor } from "@/lib/skyjar";

const TYPING_MS = 350;

type Lookup = { found: Recipient | null; problem: string | null };
const NOBODY: Lookup = { found: null, problem: null };

/** Who the words in a "to" box mean, a moment after the typing stops. */
export function useRecipient(typed: string): Lookup & { looking: boolean } {
  const to = typed.trim();
  const [answer, setAnswer] = useState<Lookup & { to: string }>({ ...NOBODY, to: "" });

  useEffect(() => {
    if (!to) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const lookup: Lookup = await visitor.recipient(to).then(
        (found) => ({ found, problem: null }),
        (error: unknown) => ({ found: null, problem: error instanceof Error ? error.message : "That could not be looked up." }),
      );
      if (!stale) setAnswer({ ...lookup, to });
    }, TYPING_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [to]);

  // An answer about earlier words is no answer.
  if (!to) return { ...NOBODY, looking: false };
  if (answer.to !== to) return { ...NOBODY, looking: true };
  return { ...answer, looking: false };
}
