import { sha256, toHex } from "./bytes";

/** What a provider signs when it takes a Lightning payment for someone. */
export interface Promised {
  /** The Skyjar contract that enforces the promise. */
  contract: string;
  receiver: string;
  /** Thousandths of a satoshi per USDC, fee included. */
  msatPerUsdc: bigint;
}

/** What a payment is for, as LNURL metadata. The invoice carries its sha256. */
export function plainTerms(
  text: string,
  /** The Lightning address being paid, when there is one. */
  lightningAddress?: string,
): string {
  return JSON.stringify(describe(text, lightningAddress));
}

/**
 * The description behind an instant invoice: LNURL metadata whose last entry is
 * the promise. The invoice carries its sha256, so signing the invoice signs the
 * promise. Must match `contracts/skyjar/src/terms.rs`.
 */
export function promiseTerms(
  text: string,
  { contract, receiver, msatPerUsdc }: Promised,
  lightningAddress?: string,
): string {
  const promise = ["application/skyjar", `v1:${contract}:${receiver}:${msatPerUsdc}`];
  return JSON.stringify([...describe(text, lightningAddress), promise]);
}

function describe(text: string, lightningAddress?: string): string[][] {
  return [["text/plain", text], ...(lightningAddress ? [["text/identifier", lightningAddress]] : [])];
}

export function readPromise(terms: string): Promised | null {
  const match = /\["application\/skyjar","v1:([A-Z2-7]{56}):([A-Z2-7]{56}):(\d+)"\]\]$/.exec(terms);
  return match && { contract: match[1]!, receiver: match[2]!, msatPerUsdc: BigInt(match[3]!) };
}

export function termsHash(terms: string): string {
  return toHex(sha256(terms));
}

/** What a Lightning node signs to join `contract` as `provider`. */
export function joinMessage(contract: string, provider: string): string {
  return `skyjar:join:${contract}:${provider}`;
}
