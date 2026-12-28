import { dialled, operatorOf } from "@skyjar/sdk";

/**
 * Airtime is simulated: the money and the contract are real, the phone is not
 * topped up. A real reseller goes behind `topUp`, and nothing else changes.
 */

export const LEAST_NGN = 50;
export const MOST_NGN = 50_000;

export interface Phone {
  /** With the country code: +2348031234567. */
  number: string;
  operator: string;
}

/** Read a Nigerian mobile number, with or without its country code. */
export function readPhone(text: string): Phone | null {
  const number = dialled(text);
  const operator = operatorOf(number);
  return operator && /^0\d{10}$/.test(number) ? { number: `+234${number.slice(1)}`, operator } : null;
}

/** Top up a phone. Numbers ending in 0000 fail, to show what happens then. */
export async function topUp(number: string): Promise<{ sent: true } | { sent: false; reason: string }> {
  return number.endsWith("0000")
    ? { sent: false, reason: "The operator did not accept this number, so the money went back." }
    : { sent: true };
}
