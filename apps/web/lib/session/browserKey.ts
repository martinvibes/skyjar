// SPDX-License-Identifier: Apache-2.0

import { Keypair } from "@stellar/stellar-sdk";
import { keypairSigner } from "@skyjar/sdk";
import { DEPLOYMENT } from "@/lib/skyjar";
import type { Identity } from "./identity";

// A key that lives in this browser's storage and nowhere else. It is for
// trying Skyjar out: whoever can open the browser can spend from it, and
// clearing the browser's data loses it. Signing out keeps it, so that coming
// back opens the same wallet.

const KEY = "skyjar.key";

/** The key made here before, or a new one. */
export function browserIdentity(): Identity {
  const secret = localStorage.getItem(KEY) ?? Keypair.random().secret();
  localStorage.setItem(KEY, secret);
  return {
    via: "browser",
    keeper: "This browser",
    signer: keypairSigner(Keypair.fromSecret(secret), DEPLOYMENT.networkPassphrase),
  };
}

export function hasBrowserKey(): boolean {
  return localStorage.getItem(KEY) !== null;
}

/** Throw the key away. What is in the wallet is lost, unless the key was saved elsewhere. */
export function forgetBrowserKey(): void {
  localStorage.removeItem(KEY);
}

/** For taking the wallet elsewhere. Every Stellar wallet can import it. */
export function browserSecret(): string | null {
  return localStorage.getItem(KEY);
}
