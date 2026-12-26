import { badRequest } from "../errors";
import { fetchPublic } from "./public-web";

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

function checksum(values: number[]): number {
  const generator = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  return values.reduce((sum, value) => {
    const top = sum >>> 25;
    const next = ((sum & 0x1ffffff) << 5) ^ value;
    return generator.reduce((acc, word, bit) => ((top >> bit) & 1 ? acc ^ word : acc), next) >>> 0;
  }, 1);
}
