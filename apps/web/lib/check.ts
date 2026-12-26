// SPDX-License-Identifier: Apache-2.0

import { Courier, sha256, fromHex, toHex, type Call, type DeliveryRecord, type OrderRecord, type PaymentRecord } from "@skyjar/sdk";
import { DEPLOYMENT, visitor } from "@/lib/skyjar";

// Checking and claiming without Skyjar's server. Everything here goes from the
// browser to Stellar, so it works the same if the server lies or is gone.

/** What the contract has on record for something a visitor typed. */
export type Answer =
  | { kind: "payment"; hash: string; record: PaymentRecord }
  | { kind: "delivery"; hash: string; provider: string; record: DeliveryRecord }
  | { kind: "order"; id: bigint; record: OrderRecord }
  | { kind: "nothing"; hash: string | null };

/** Look up an invoice, its payment hash, or the number of an airtime order. */
export async function lookUp(words: string): Promise<Answer> {
  const { contract } = visitor;
  const asked = words.trim().replace(/^lightning:/i, "").toLowerCase();
  if (/^\d{1,20}$/.test(asked)) {
    const id = BigInt(asked);
    const record = await contract.order(id);
    return record ? { kind: "order", id, record } : { kind: "nothing", hash: null };
  }
  if (/^[0-9a-f]{64}$/.test(asked)) {
    // A hash alone does not say who it belongs to. For that one thing, ask the server.
    return byHash(asked, async () => (await visitor.status()).provider?.address ?? null);
  }
  const { paymentHash, nodeId } = await contract.invoice(asked);
  return byHash(paymentHash, () => contract.providerOf(nodeId));
}

async function byHash(hash: string, whoAnswers: () => Promise<string | null>): Promise<Answer> {
  const { contract } = visitor;
  const [payment, provider] = await Promise.all([contract.payment(hash), whoAnswers().catch(() => null)]);
  if (payment) return { kind: "payment", hash, record: payment };
  const delivery = provider && (await contract.delivery(provider, hash));
  return delivery ? { kind: "delivery", hash, provider, record: delivery } : { kind: "nothing", hash };
}

/** The hash a receipt opens, or null when it is not written like a receipt. */
export function hashOf(receipt: string): string | null {
  return /^[0-9a-f]{64}$/i.test(receipt.trim()) ? toHex(sha256(fromHex(receipt.trim()))) : null;
}

/** Take a call that needs nobody's permission to the contract, from a throwaway
 *  account that pays the network fee. Returns the transaction. */
export async function sendFromAnyone(call: Call, say: (message: string) => void): Promise<string> {
  say("Getting a throwaway Stellar account to send it from.");
  const courier = await Courier.hire(DEPLOYMENT);
  say("The contract is checking it.");
  return (await courier.send(call)).hash;
}
