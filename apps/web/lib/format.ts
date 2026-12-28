// SPDX-License-Identifier: Apache-2.0

import { fromStroops } from "@skyjar/sdk";

/** `GBZX…4T7Q`: enough of a Stellar address to recognise it. */
export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

/** The head and tail of any long id: a hash, an invoice, a transaction. */
export function shortId(id: string): string {
  return id.length > 22 ? `${id.slice(0, 10)}…${id.slice(-6)}` : id;
}

/** Who a payment is for, ready to show. A Stellar address in it is cut short. */
export function whoIs(label: string): string {
  return label.replace(/\b[GC][A-Z2-7]{55}\b/g, (address) => shortId(address));
}

/** A USDC amount as people write money. Under a dollar it keeps two more
 *  decimals, because that is where fees and bonds live. */
export function usdc(amount: string | number): string {
  const value = Number(amount);
  const maximumFractionDigits = Math.abs(value) < 1 ? 4 : 2;
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits });
}

/** The same, from stroops. An ellipsis until the amount is known. */
export function usdcOf(stroops: bigint | null): string {
  return stroops === null ? "…" : usdc(fromStroops(stroops));
}

/** Millisats as whole sats, grouped. */
export function sats(msat: string | number | bigint): string {
  return (BigInt(msat) / 1000n).toLocaleString("en-US");
}

export function naira(amount: number): string {
  return `₦${amount.toLocaleString("en-US")}`;
}

const MOMENT = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

/** `Dec 28, 2026, 5:55 PM`, where the visitor is. Takes Unix seconds. */
export function moment(seconds: number): string {
  return MOMENT.format(seconds * 1000);
}

/** A length of time in its largest whole unit: `48 hours`, `7 days`. */
export function span(seconds: number): string {
  const [size, unit] = seconds >= 3 * 86_400 ? [86_400, "day"] : seconds >= 3_600 ? [3_600, "hour"] : seconds >= 60 ? [60, "minute"] : [1, "second"];
  const count = Math.round(seconds / Number(size));
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** `2 minutes ago`, `yesterday`. Takes milliseconds. */
export function ago(at: number, now = Date.now()): string {
  const seconds = Math.round((at - now) / 1000);
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return RELATIVE.format(Math.trunc(seconds / size), unit);
  }
  return "just now";
}

const TIME = new Intl.DateTimeFormat("en", { timeStyle: "short" });
const DAY = new Intl.DateTimeFormat("en", { weekday: "long", month: "short", day: "numeric" });

/** `5:55 PM`. Takes milliseconds. */
export const timeOf = (at: number): string => TIME.format(at);

/** `Today`, `Yesterday`, or `Friday, Dec 25`. Takes milliseconds. */
export function dayOf(at: number, now = Date.now()): string {
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(at)) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : DAY.format(at);
}

/** How long something took: `4.2 seconds`. Takes milliseconds. */
export function took(ms: number): string {
  return ms < 60_000 ? `${(ms / 1000).toFixed(1)} seconds` : span(Math.round(ms / 1000));
}
