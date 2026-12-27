// SPDX-License-Identifier: Apache-2.0

import type { NewPayment, OwnPayLink } from "@skyjar/sdk";
import type { Member } from "@/components/session/SessionProvider";

/** What the form for paying someone is filled in with. */
export type Draft = { to: string; amount: string; note: string; drill: boolean };

export const NO_DRAFT: Draft = { to: "", amount: "", note: "", drill: false };

type Nothing = Record<never, never>;

/** Every sheet of the app, and what it has to be told. */
export type FlowProps = {
  signIn: {
    /** What they were about to do. It goes on as soon as they are in. */
    then?: (member: Member) => void;
  };
  send: { draft?: Partial<Draft> };
  airtime: { phone?: string };
  /** From a price to a receipt. */
  pay: { offer: NewPayment; back?: () => void };
  address: Nothing;
  ask: Nothing;
  /** Without a link, it makes one. */
  link: { link?: OwnPayLink; onChange?: () => void };
  record: { id: string };
  cheat: Nothing;
  claim: Nothing;
  rename: Nothing;
  key: Nothing;
  leave: Nothing;
  network: Nothing;
  more: Nothing;
};

export type FlowName = keyof FlowProps;
