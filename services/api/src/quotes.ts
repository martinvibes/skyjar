/**
 * Pricing: millisatoshis per USDC, from two public BTC/USD sources with a
 * spread check, or from SKYJAR_MSAT_PER_USDC in test mode. Also fetches an
 * invoice for a Lightning address / cashtag.
 */
import { config } from "./config";

export interface Rate {
  msatPerUsdc: number;
  source: string;
}

const MSAT_PER_BTC = 100_000_000_000;

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return (await res.json()) as T;
}

export async function getRate(): Promise<Rate> {
  if (config.msatPerUsdcOverride) {
    return { msatPerUsdc: config.msatPerUsdcOverride, source: "test-override" };
  }
  const [coinbase, kraken] = await Promise.all([
    fetchJson<{ data: { amount: string } }>("https://api.coinbase.com/v2/prices/BTC-USD/spot").then((r) => Number(r.data.amount)),
    fetchJson<{ result: { XXBTZUSD: { c: [string] } } }>("https://api.kraken.com/0/public/Ticker?pair=XBTUSD").then((r) =>
      Number(r.result.XXBTZUSD.c[0]),
    ),
  ]);
  if (!Number.isFinite(coinbase) || !Number.isFinite(kraken)) throw new Error("rate source unavailable");
  const spreadBps = (Math.abs(coinbase - kraken) / Math.min(coinbase, kraken)) * 10_000;
  if (spreadBps > config.maxRateSpreadBps) {
    throw new Error(`rate sources disagree by ${spreadBps.toFixed(0)} bps; refusing to quote`);
  }
  const usdPerBtc = (coinbase + kraken) / 2;
  return { msatPerUsdc: Math.round(MSAT_PER_BTC / usdPerBtc), source: "coinbase+kraken" };
}

/** USDC stroops (7 decimals) needed to cover `msat` at `msatPerUsdc`. */
export function usdcForMsat(msat: number, msatPerUsdc: number): bigint {
  const num = BigInt(Math.ceil(msat)) * 10_000_000n;
  const den = BigInt(Math.max(1, Math.floor(msatPerUsdc)));
  return (num + den - 1n) / den;
}

export function feeOn(amount: bigint): bigint {
  return (amount * BigInt(config.provider.feeBps) + 9999n) / 10000n;
}

export function usdcToStroops(usdc: string | number): bigint {
  const [whole, frac = ""] = String(usdc).split(".");
  const padded = (frac + "0000000").slice(0, 7);
  return BigInt(whole || "0") * 10_000_000n + BigInt(padded);
}

export function stroopsToUsdc(stroops: bigint | string): string {
  const v = BigInt(stroops);
  const whole = v / 10_000_000n;
  const frac = (v % 10_000_000n).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

/** Resolve a Lightning address (user@domain) to its LNURL-pay callback URL. */
export async function lnurlpForAddress(address: string): Promise<{ callback: string; minSendable: number; maxSendable: number }> {
  const [user, domain] = address.split("@");
  if (!user || !domain) throw new Error("invalid Lightning address");
  const meta = await fetchJson<{ callback?: string; minSendable?: number; maxSendable?: number }>(
    `https://${domain}/.well-known/lnurlp/${encodeURIComponent(user)}`,
  );
  if (!meta.callback) throw new Error("address did not return an LNURL callback");
  return {
    callback: meta.callback,
    minSendable: meta.minSendable ?? 1000,
    maxSendable: meta.maxSendable ?? 1_000_000_000,
  };
}

/** Ask an LNURL-pay callback for an invoice of `msat`. */
export async function invoiceFromLnurlp(address: string, msat: number): Promise<string> {
  const { callback, minSendable, maxSendable } = await lnurlpForAddress(address);
  if (msat < minSendable || msat > maxSendable) {
    throw new Error(`amount out of range for ${address} (${minSendable}..${maxSendable} msat)`);
  }
  const url = `${callback}${callback.includes("?") ? "&" : "?"}amount=${msat}`;
  const res = await fetchJson<{ pr?: string; reason?: string }>(url);
  if (!res.pr) throw new Error(res.reason ?? "LNURL callback returned no invoice");
  return res.pr;
}
