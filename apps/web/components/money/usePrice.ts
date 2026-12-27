// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import type { PaymentRequest } from "@skyjar/sdk";
import { useFlows, useGate } from "@/components/flows/FlowsProvider";
import { explain, type Trouble } from "@/lib/explain";

/** Asks what a payment costs, and opens the sheet that says so. Nothing moves. */
export function usePrice() {
  const gate = useGate();
  const { open } = useFlows();
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);

  /** `back` leads from the price to where the question was asked. */
  function ask(request: Omit<PaymentRequest, "payer">, back?: () => void) {
    gate(async (member) => {
      setBusy(true);
      setTrouble(null);
      try {
        await member.open();
        open("pay", { offer: await member.skyjar.prepare(request), back });
      } catch (error) {
        setTrouble(explain(error, "There is no price for this"));
      } finally {
        setBusy(false);
      }
    });
  }

  return { busy, trouble, ask, forget: () => setTrouble(null) };
}
