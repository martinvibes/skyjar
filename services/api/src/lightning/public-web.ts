import { lookup } from "node:dns";
import { get } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import { badRequest } from "../errors";

const TIMEOUT_MS = 8_000;
const MOST_BYTES = 100_000;

/**
 * Fetch JSON from an address that a stranger gave us. It has to be a public
 * website, so nobody can use this server to look around our private network.
 */
export async function fetchPublic(url: string): Promise<Record<string, unknown>> {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw badRequest("That is not a web address.");
  }
  const { protocol, hostname, port } = target;
  try {
    // An address written as numbers is never looked up, so `publicLookup` would not see it.
    const byNumber = isIP(hostname.replace(/[[\]]/g, "")) > 0;
    if (protocol !== "https:" || port !== "" || byNumber) throw new Error("not a public website");
    const reply: unknown = JSON.parse(await read(target));
    if (typeof reply !== "object" || reply === null) throw new Error("not a JSON object");
    return reply as Record<string, unknown>;
  } catch {
    throw badRequest(`${hostname} did not answer like a Lightning wallet.`);
  }
}

/** Redirects are not followed, because they could lead anywhere. */
function read(target: URL): Promise<string> {
  return new Promise((resolve, reject) => {
    const options = { lookup: publicLookup, signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } };
    get(target, options, (reply) => void readAtMost(reply, MOST_BYTES).then(resolve, reject)).on("error", reject);
  });
}

/**
 * Look a name up, and refuse it if it leads anywhere private. The connection is
 * made to the very address that was checked, so it cannot change in between.
 */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return callback(error, []);
    if (!found.every(({ address }) => isPublic(address))) {
      return callback(new Error(`${hostname} is not on the public internet`), []);
    }
    if (options.all) callback(null, found);
    else callback(null, found[0]!.address, found[0]!.family);
  });
};

export async function readAtMost(stream: Readable, bytes: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > bytes) throw new Error("the answer is too long"); // leaving the loop closes the connection
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function isPublic(address: string): boolean {
  if (isIP(address) === 6) return PUBLIC_V6.check(address, "ipv6") && !RESERVED.check(address, "ipv6");
  return !RESERVED.check(address, "ipv4");
}

/** The part of IPv6 that is given out for the internet. */
const PUBLIC_V6 = new BlockList();
PUBLIC_V6.addSubnet("2000::", 3, "ipv6");

const RESERVED = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const) {
  RESERVED.addSubnet(network, bits, "ipv4");
}
for (const [network, bits] of [
  ["2001::", 32], // Teredo and 6to4 carry an IPv4 address inside, which could be a private one
  ["2002::", 16],
] as const) {
  RESERVED.addSubnet(network, bits, "ipv6");
}
