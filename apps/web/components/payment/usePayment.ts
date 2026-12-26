// SPDX-License-Identifier: Apache-2.0

"use client";

import { useCallback, useRef, useState } from "react";
import { isFinal, type NewPayment, type Payment, type PaymentRequest } from "@skyjar/sdk";
import { useSession, type Member } from "@/components/session/SessionProvider";
import type { Action } from "@/lib/action";
import { endingOf, progressOf } from "@/lib/words";

export type OnePayment = {
  /** A price that is waiting for a yes. */
  offer: NewPayment | null;
  /** The payment itself, once it is signed. It changes as it moves along. */
  payment: Payment | null;
  /** Ask what a payment would cost. Nothing moves. */
  price: (request: Omit<PaymentRequest, "payer">) => Promise<void>;
  /** Sign the offer, send it, and stay with it until it is over. */
  send: Action;
  /** Forget the price. A payment that is still on its way stays in view. */
  clear: () => void;
};

/** One payment at a time, from its price to its receipt. */
export function usePayment({ skyjar }: Member): OnePayment {
  const { refresh } = useSession();
  const [offer, setOffer] = useState<NewPayment | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  /** Counts the prices asked for, so that an earlier payment does not come back into view. */
  const latest = useRef(0);

  const price = useCallback(
    async (request: Omit<PaymentRequest, "payer">) => {
      latest.current += 1;
      setOffer(null);
      setPayment(null);
      setOffer(await skyjar.prepare(request));
    },
    [skyjar],
  );

  const send = useCallback<Action>(
    async (say) => {
      if (!offer) throw new Error("Ask for the price first.");
      const mine = latest.current;
      say(progressOf(offer.payment));
      const signed = await skyjar.confirm(offer);
      setOffer(null);
      const show = (now: Payment) => {
        if (latest.current === mine) setPayment(now);
        say(progressOf(now));
        void refresh();
      };
      show(signed);
      const ended = await skyjar.follow(signed, show);
      return endingOf(ended);
    },
    [offer, skyjar, refresh],
  );

  const clear = useCallback(() => {
    setOffer(null);
    setPayment((now) => (now && !isFinal(now) ? now : null));
  }, []);

  return { offer, payment, price, send, clear };
}
