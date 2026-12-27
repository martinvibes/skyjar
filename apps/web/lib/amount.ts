// SPDX-License-Identifier: Apache-2.0

import { toStroops } from "@skyjar/sdk";
import { usdcOf } from "@/lib/format";

// Amounts of USDC as people type them. The server has the last word, but
// nobody should have to press a button to hear that zero is not an amount.

/** Keeps what can be part of an amount: digits, one point, seven decimals. */
export function tidyAmount(typed: string): string {
  const text = typed.includes(".") ? typed.replace(/,/g, "") : typed.replace(",", ".");
  const [whole = "", ...rest] = text.replace(/[^\d.]/g, "").split(".");
  return rest.length === 0 ? whole : `${whole}.${rest.join("").slice(0, 7)}`;
}

/** The amount, written the way the server reads it: "5." is 5, and ".5" is 0.5. */
export function exactAmount(typed: string): string {
  return typed.replace(/\.$/, "").replace(/^\./, "0.");
}

type Limits = {
  /** The most the provider takes at once, as text. */
  most?: string;
  /** What is in the wallet, in stroops. */
  balance?: bigint | null;
};

/** What is wrong with an amount, or null when it will do. */
export function problemWithAmount(typed: string, limits: Limits = {}): string | null {
  if (!/\d/.test(typed)) return "Type an amount.";
  if (stroopsIn(typed) === null) return "That is not an amount.";
  if (stroopsIn(typed) === 0n) return "It has to be more than zero.";
  return tooMuch(typed, limits);
}

/** The one problem worth mentioning before someone is done typing. */
export function tooMuch(typed: string, { most, balance }: Limits): string | null {
  const stroops = stroopsIn(typed);
  if (stroops === null) return null;
  if (most !== undefined && stroops > toStroops(most)) return `The most at once is ${usdcOf(toStroops(most))} USDC.`;
  if (balance != null && stroops > balance) return `You have ${usdcOf(balance)} USDC.`;
  return null;
}

function stroopsIn(typed: string): bigint | null {
  try {
    return toStroops(exactAmount(typed));
  } catch {
    return null;
  }
}
