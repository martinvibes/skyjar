// SPDX-License-Identifier: Apache-2.0

import type { Signer } from "@skyjar/sdk";

/** Someone who can sign, and what keeps their key. */
export type Identity = {
  via: "privy" | "wallet" | "browser";
  /** What keeps the key, as shown on screen: "Privy", "Varial", "This browser". */
  keeper: string;
  signer: Signer;
  /** Which wallet to look for next time. Only for `via: "wallet"`. */
  walletId?: string;
};

/** What this browser remembers between visits. Never a Privy or wallet key:
 *  those stay where they are. */
type Remembered = Pick<Identity, "via" | "walletId"> & { address: string; token?: string };

const SESSION = "skyjar.session";

export function remember({ via, walletId, signer }: Identity, token?: string): void {
  const remembered: Remembered = { via, walletId, address: signer.address, token };
  localStorage.setItem(SESSION, JSON.stringify(remembered));
}

export function recall(): Remembered | null {
  try {
    return JSON.parse(localStorage.getItem(SESSION) ?? "null") as Remembered | null;
  } catch {
    return null;
  }
}

export function forget(): void {
  localStorage.removeItem(SESSION);
}
