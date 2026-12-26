// SPDX-License-Identifier: Apache-2.0

/** Every screen in the app: where it is, what it is called, the hue it wears
 *  and the number key that opens it. The side column, the loading state and the
 *  screens themselves all read this one list. */

export type PlaceId = "wallet" | "send" | "airtime" | "receive" | "links" | "cash-out" | "provider" | "verify" | "you";

export type Place = {
  id: PlaceId;
  href: string;
  name: string;
  /** Shown under the name when the place is open. */
  blurb: string;
  hue: string;
  key: string;
};

export type PlaceGroup = { label: string; places: Place[] };

export const PLACE_GROUPS: PlaceGroup[] = [
  {
    label: "Your money",
    places: [{ id: "wallet", href: "/wallet", name: "Wallet", blurb: "Balance and activity", hue: "#3DDC97", key: "1" }],
  },
  {
    label: "Money out",
    places: [
      { id: "send", href: "/send", name: "Send", blurb: "Pay anyone on Lightning", hue: "#FFC857", key: "2" },
      { id: "airtime", href: "/airtime", name: "Airtime", blurb: "Top up a phone", hue: "#22D3EE", key: "3" },
    ],
  },
  {
    label: "Money in",
    places: [
      { id: "receive", href: "/receive", name: "Receive", blurb: "Your Lightning address", hue: "#9BE15D", key: "4" },
      { id: "links", href: "/links", name: "Links", blurb: "Send a bill as a link", hue: "#D08CFF", key: "5" },
    ],
  },
  {
    label: "In the works",
    places: [{ id: "cash-out", href: "/cash-out", name: "Cash out", blurb: "To your bank", hue: "#FF8FB1", key: "6" }],
  },
  {
    label: "Keeps it honest",
    places: [{ id: "provider", href: "/provider", name: "Provider", blurb: "Its deposit and its limits", hue: "#7AA2FF", key: "7" }],
  },
];

/** Checking a payment is a lens on every screen, not one of them, so it sits
 *  apart from the groups. */
export const VERIFY: Place = {
  id: "verify",
  href: "/verify",
  name: "Check a payment",
  blurb: "Straight from the contract",
  hue: "#A78BFA",
  key: "8",
};

/** The visitor's own account. */
export const YOU: Place = {
  id: "you",
  href: "/you",
  name: "You",
  blurb: "Sign in for a wallet",
  hue: "#3DDC97",
  key: "0",
};

export const PLACES: Place[] = [...PLACE_GROUPS.flatMap((group) => group.places), VERIFY, YOU];

export function place(id: PlaceId): Place {
  const found = PLACES.find((p) => p.id === id);
  if (!found) throw new Error(`No screen is called ${id}.`);
  return found;
}

export const hueOf = (id: PlaceId): string => place(id).hue;

/** The first screen a visitor lands on from the marketing page. */
export const APP_HOME = "/wallet";
