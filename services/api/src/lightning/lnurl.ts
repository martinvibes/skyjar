import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { badRequest } from "../errors";

/** An offer to be paid, as LUD-06 describes it. */
export interface PayOffer {
  callback: string;
  minMsat: number;
  maxMsat: number;
  /** Longest note that can go with the payment. 0 when notes are not taken. */
  noteLength: number;
}

const ALPHABET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";

export function addressUrl(lightningAddress: string): string {
  const [user, domain] = lightningAddress.split("@");
  return `https://${domain}/.well-known/lnurlp/${encodeURIComponent(user!)}`;
}

/** The web address inside an `lnurl1…` code. */
export function decodeLnurl(code: string): string {
  const lower = code.toLowerCase();
  const values = [...lower.slice(lower.lastIndexOf("1") + 1)].map((char) => ALPHABET.indexOf(char));
  const prefix = [3, 3, 3, 3, 3, 0, 12, 14, 21, 18, 12]; // "lnurl", spread out as bech32 asks
  if (!lower.startsWith("lnurl1") || values.includes(-1) || checksum([...prefix, ...values]) !== 1) {
    throw badRequest("That LNURL has a typing mistake in it.");
  }
  const bytes: number[] = [];
  let bits = 0;
  let buffer = 0;
  for (const value of values.slice(0, -6)) {
    buffer = ((buffer << 5) | value) & 0xfff;
    bits += 5;
    if (bits >= 8) bytes.push((buffer >> (bits -= 8)) & 0xff);
  }
  return Buffer.from(bytes).toString("utf8");
}

export async function readOffer(url: string): Promise<PayOffer> {
  const reply = await fetchPublic(url);
  if (reply.tag !== "payRequest" || typeof reply.callback !== "string") {
    throw badRequest(typeof reply.reason === "string" ? reply.reason : "Nobody can be paid there.");
  }
  return {
    callback: reply.callback,
    minMsat: Number(reply.minSendable) || 1,
    maxMsat: Number(reply.maxSendable) || 0,
    noteLength: Number(reply.commentAllowed) || 0,
  };
}

export async function requestInvoice(offer: PayOffer, msat: number, note?: string): Promise<string> {
  const url = new URL(offer.callback);
  url.searchParams.set("amount", String(msat));
  if (note && offer.noteLength > 0) url.searchParams.set("comment", note.slice(0, offer.noteLength));
  const reply = await fetchPublic(url.href);
  if (typeof reply.pr !== "string") {
    throw badRequest(typeof reply.reason === "string" ? reply.reason : "Their wallet did not send an invoice.");
  }
  return reply.pr;
}

/**
 * Fetch JSON from an address that a stranger gave us. It has to be a public
 * website, so nobody can use this server to look around our private network.
 */
async function fetchPublic(url: string): Promise<Record<string, unknown>> {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw badRequest("That is not a web address.");
  }
  const unreachable = badRequest(`${target.hostname} did not answer like a Lightning wallet.`);
  if (target.protocol !== "https:" || target.port !== "" || isIP(target.hostname)) throw unreachable;
  try {
    const found = await lookup(target.hostname, { all: true });
    if (found.some(({ address, family }) => PRIVATE.check(address, family === 6 ? "ipv6" : "ipv4"))) throw unreachable;
    const reply = await fetch(target, { signal: AbortSignal.timeout(8_000), redirect: "error" });
    const text = await reply.text();
    if (text.length > 100_000) throw unreachable;
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw unreachable;
  }
}

const PRIVATE = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  PRIVATE.addSubnet(network, bits, "ipv4");
}
for (const [network, bits] of [
  ["::", 127],
  ["fc00::", 7],
  ["fe80::", 10],
] as const) {
  PRIVATE.addSubnet(network, bits, "ipv6");
}

function checksum(values: number[]): number {
  const generator = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  return values.reduce((sum, value) => {
    const top = sum >>> 25;
    const next = ((sum & 0x1ffffff) << 5) ^ value;
    return generator.reduce((acc, word, bit) => ((top >> bit) & 1 ? acc ^ word : acc), next) >>> 0;
  }, 1);
}
