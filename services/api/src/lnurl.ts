/**
 * Terms committed to an instant invoice's description hash.
 *
 *   skyjar:v1:<receiver>:<msat_per_usdc>
 *
 * The contract's `claim_unpaid` recomputes sha256(terms), checks it against
 * the invoice's description hash, and pays the receiver from the provider's
 * deposit if the provider collected the Lightning payment and never delivered.
 */
import { createHash } from "node:crypto";
import { config } from "./config";

export function encodeTerms(receiver: string, msatPerUsdc: number): string {
  return `skyjar:v1:${receiver}:${Math.floor(msatPerUsdc)}`;
}

export function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

export function termsHash(terms: string): string {
  return sha256Hex(Buffer.from(terms, "utf8"));
}

const BECH32_CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32_GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function bech32Polymod(values: number[]): number {
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= BECH32_GEN[i];
  }
  return chk >>> 0;
}

/** Decode an LNURL (bech32, no length limit) to its https URL. */
export function decodeLnurl(lnurl: string): string {
  const lower = lnurl.toLowerCase();
  const pos = lower.lastIndexOf("1");
  if (pos < 1 || pos + 7 > lower.length) throw new Error("invalid LNURL");
  const hrp = lower.slice(0, pos);
  const data = [...lower.slice(pos + 1)].map((c) => {
    const i = BECH32_CHARSET.indexOf(c);
    if (i < 0) throw new Error("invalid LNURL character");
    return i;
  });
  const expanded = [...hrp].map((c) => c.charCodeAt(0) >> 5).concat([0], [...hrp].map((c) => c.charCodeAt(0) & 31));
  if (bech32Polymod(expanded.concat(data)) !== 1) throw new Error("invalid LNURL checksum");
  const words = data.slice(0, -6);
  let acc = 0;
  let bits = 0;
  const bytes: number[] = [];
  for (const w of words) {
    acc = (acc << 5) | w;
    bits += 5;
    while (bits >= 8) {
      bits -= 8;
      bytes.push((acc >> bits) & 0xff);
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

export interface LnurlPayResponse {
  callback: string;
  maxSendable: number;
  minSendable: number;
  metadata: string;
  tag: "payRequest";
  commentAllowed: number;
}

/** Build the LNURL-pay response for `<name>@<domain>`. */
export function lnurlpResponse(name: string): LnurlPayResponse {
  const base = config.publicUrl.replace(/\/$/, "");
  return {
    callback: `${base}/lnurlp/${encodeURIComponent(name)}/callback`,
    maxSendable: 100_000_000, // 100k sats
    minSendable: 1_000, // 1 sat
    metadata: JSON.stringify([["text/plain", `Pay ${name} on Skyjar`]]),
    tag: "payRequest",
    commentAllowed: 0,
  };
}

/**
 * What `<name>@<domain>` resolves to. A Stellar address pays itself; a phone
 * number buys airtime (handled by the top-up seller).
 */
export function resolveLnurlName(name: string): { kind: "stellar"; receiver: string } | { kind: "phone"; phone: string } | null {
  if (/^G[A-Z2-7]{55}$/.test(name)) return { kind: "stellar", receiver: name };
  const digits = name.replace(/[\s()-]/g, "");
  if (/^0[789][01]\d{8}$/.test(digits) || /^\+[1-9]\d{7,14}$/.test(digits)) return { kind: "phone", phone: digits };
  return null;
}
