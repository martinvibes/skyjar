// SPDX-License-Identifier: Apache-2.0

import { SkyjarError } from "@skyjar/sdk";

/** What went wrong, and what to do about it. */
export type Trouble = { title: string; note: string };

/** A wallet that did not sign. */
export class WalletError extends Error {
  /** Set when its owner said no, as opposed to something breaking. */
  readonly declined: boolean;

  constructor(message: string | undefined, wallet: string) {
    const declined = /declin|reject|denied|cancel|clos|abort/i.test(message ?? "");
    super(declined ? "Nothing was signed. Try again when you are ready." : message ? `${wallet} said: ${message}` : `${wallet} did not answer.`);
    this.declined = declined;
  }
}

/** Turns whatever was thrown into words. `title` is what did not work, for
 *  when the server knows exactly why. */
export function explain(error: unknown, title = "That did not work"): Trouble {
  if (error instanceof WalletError) {
    return { title: error.declined ? "You said no in your wallet" : title, note: error.message };
  }
  if (!(error instanceof SkyjarError)) {
    return { title, note: error instanceof Error ? error.message : "Try again in a moment." };
  }
  if (error.status === 0) return { title: "Cannot reach Skyjar", note: "Check your connection and try again." };
  if (error.status === 429) return { title: "Too many tries at once", note: "Wait a few seconds and try again." };
  if (error.status === 503) return { title: "Not ready yet", note: error.message };
  if (error.status >= 500) {
    return { title: "Something broke on our side", note: "Try again in a moment. Your activity shows what went through." };
  }
  return { title, note: error.message };
}
