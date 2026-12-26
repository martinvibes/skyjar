// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useState } from "react";
import { isFinal, type Incoming, type Skyjar } from "@skyjar/sdk";

const LOOK_MS = 1_500;

/** An invoice someone is waiting on, kept up to date until it is over. */
export function useInvoice(skyjar: Skyjar) {
  const [invoice, setInvoice] = useState<Incoming | null>(null);
  const open = invoice && !isFinal(invoice) ? invoice.hash : null;

  useEffect(() => {
    if (!open) return;
    let stopped = false;
    const timer = setInterval(async () => {
      // A missed look is no news. The next one comes in a moment.
      const latest = await skyjar.incoming(open).catch(() => null);
      if (!stopped && latest) setInvoice(latest);
    }, LOOK_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [skyjar, open]);

  return [invoice, setInvoice] as const;
}
