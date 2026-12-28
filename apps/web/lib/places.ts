// SPDX-License-Identifier: Apache-2.0

import type { IconName } from "@/components/ui/Icon";

// Every screen of the app: where it is, what it is called, the hue it wears and
// the number key that opens it. The sidebar, the tabs of a phone and the
// screens themselves all read this one list.

export type PlaceId = "wallet" | "activity" | "send" | "airtime" | "receive" | "links" | "cash-out" | "provider" | "verify" | "you";

export type Place = {
  id: PlaceId;
  href: string;
  name: string;
  icon: IconName;
  hue: string;
  key: string;
  /** There to look at. It does not move money yet. */
  soon?: true;
};

/** What people do with their money. */
export const MONEY: Place[] = [
  { id: "wallet", href: "/wallet", name: "Wallet", icon: "wallet", hue: "#3DDC97", key: "1" },
  { id: "activity", href: "/activity", name: "Activity", icon: "activity", hue: "#5AC8FA", key: "2" },
  { id: "send", href: "/send", name: "Send", icon: "out", hue: "#FFC857", key: "3" },
  { id: "airtime", href: "/airtime", name: "Airtime", icon: "phone", hue: "#22D3EE", key: "4" },
  { id: "receive", href: "/receive", name: "Receive", icon: "in", hue: "#9BE15D", key: "5" },
  { id: "links", href: "/links", name: "Links", icon: "link", hue: "#D08CFF", key: "6" },
  { id: "cash-out", href: "/cash-out", name: "Cash out", icon: "bank", hue: "#FF8FB1", key: "7", soon: true },
];

/** Why they do not have to trust anyone with it. */
export const PROOF: Place[] = [
  { id: "provider", href: "/provider", name: "Provider", icon: "shield", hue: "#7AA2FF", key: "8" },
  { id: "verify", href: "/verify", name: "Check a payment", icon: "look", hue: "#A78BFA", key: "9" },
];

export const YOU: Place = { id: "you", href: "/you", name: "You", icon: "person", hue: "#3DDC97", key: "0" };

export const PLACES: Place[] = [...MONEY, ...PROOF, YOU];

export function place(id: PlaceId): Place {
  const found = PLACES.find((p) => p.id === id);
  if (!found) throw new Error(`No screen is called ${id}.`);
  return found;
}

export const hueOf = (id: PlaceId): string => place(id).hue;

/** The first screen a visitor lands on from the marketing page. */
export const APP_HOME = "/wallet";
