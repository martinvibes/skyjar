// SPDX-License-Identifier: Apache-2.0

import {
  calls,
  Courier,
  fromHex,
  sha256,
  toHex,
  type Call,
  type DeliveryRecord,
  type LockRecord,
  type OrderRecord,
  type PaymentRecord,
} from "@skyjar/sdk";
import { DEPLOYMENT, visitor } from "@/lib/skyjar";

// Checking and claiming without Skyjar's server. Everything here goes from the
// browser to Stellar, so it works the same if the server lies or is gone.

/** What the contract has on record for something a visitor typed. */
export type Answer =
  | { kind: "payment"; hash: string; record: PaymentRecord; receipt: string | null }
  | { kind: "lock"; hash: string; provider: string; record: LockRecord; receipt: string | null }
  | { kind: "delivery"; hash: string; provider: string; record: DeliveryRecord }
  | { kind: "order"; id: bigint; record: OrderRecord }
  | { kind: "nothing"; hash: string | null };

/** Look up an invoice, its payment hash, or the number of an airtime order. */
export async function lookUp(words: string): Promise<Answer> {
  const { contract } = visitor;
  const asked = words.trim().replace(/^lightning:/i, "").toLowerCase();
  if (/^\d{1,20}$/.test(asked)) {
    const id = BigInt(asked);
    const record = await underAnyProvider((provider) => contract.order(provider, id));
    return record ? { kind: "order", id, record } : { kind: "nothing", hash: null };
  }
  if (!/^[0-9a-f]{64}$/.test(asked)) {
    const { paymentHash } = await contract.invoice(asked);
    return (await byInvoice(asked)) ?? byHash(paymentHash);
  }
  const answer = await byHash(asked);
  if (answer.kind !== "nothing") return answer;
  // A delivery is kept under the invoice it was for. If this is one of ours, the server still has that.
  const invoice = await visitor.incoming(asked).then((found) => found.invoice, () => null);
  const delivery = invoice && (await byInvoice(invoice));
  return delivery && delivery.hash === asked ? delivery : answer;
}

/** USDC that was paid out for an invoice, if a provider here signed it. */
async function byInvoice(invoice: string): Promise<Extract<Answer, { kind: "delivery" }> | null> {
  const { contract } = visitor;
  const facts = await contract.invoice(invoice);
  const [provider, record] = await Promise.all([contract.providerOf(facts.nodeId), contract.delivery(facts)]);
  return provider && record ? { kind: "delivery", hash: facts.paymentHash, provider, record } : null;
}

async function byHash(hash: string): Promise<Answer> {
  const { contract } = visitor;
  const [receipt, found] = await Promise.all([
    contract.receipt(hash),
    underAnyProvider(async (provider) => {
      const [payment, lock] = await Promise.all([contract.payment(provider, hash), contract.lock(provider, hash)]);
      if (payment) return { kind: "payment", record: payment } as const;
      return lock && ({ kind: "lock", record: lock, provider } as const);
    }),
  ]);
  return found ? { ...found, hash, receipt } : { kind: "nothing", hash };
}

/** The contract keeps records under the provider that carries them out: the one we know, or the one the server names. */
async function underAnyProvider<T>(look: (provider: string) => Promise<T | null>): Promise<T | null> {
  const known = await look(DEPLOYMENT.provider);
  if (known) return known;
  const named = await visitor.status().then(({ provider }) => provider?.address, () => undefined);
  return named && named !== DEPLOYMENT.provider ? look(named) : null;
}

/** The call that pays the receiver of an invoice whose payer has a receipt: out of the lock, or else out of the deposit. */
export async function callForUnpaid(invoice: string, receipt: string, typedTerms: string): Promise<Call> {
  const { contract } = visitor;
  const { paymentHash, nodeId } = await contract.invoice(invoice);
  if (hashOf(receipt) !== paymentHash) throw new Error("This receipt does not belong to this invoice.");
  const provider = await contract.providerOf(nodeId);
  const lock = provider && (await contract.lock(provider, paymentHash));
  if (lock) return calls.claimLock(DEPLOYMENT, provider, receipt);
  const terms = typedTerms || (await visitor.incoming(paymentHash)).terms;
  return calls.claimUnpaid(DEPLOYMENT, invoice, receipt, terms);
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
