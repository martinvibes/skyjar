import type { Incoming } from "./api";
import type { ContractReader } from "./contract";
import { fromStroops, stroopsFor, toStroops } from "./money";
import { readPromise, termsHash } from "./terms";

/*
 * The API makes the invoices and says whose they are. These checks compare
 * that with what the provider signed, as the contract reads it, so a wrong or
 * dishonest API cannot send the money to someone else.
 */

type Offer = Pick<Incoming, "invoice" | "terms">;

/**
 * Before showing an invoice to a payer: a provider has signed that its money is
 * for `receiver`, and has a deposit that covers it if the money never comes.
 */
export async function checkReceiving(contract: ContractReader, offer: Offer, receiver: string, usdc?: string): Promise<void> {
  const { owed, nodeId } = await promiseFor(contract, offer, receiver);
  // The rate is a whole number, so the promise can be a hair below what was asked for.
  if (usdc && owed + owed / 100_000n + 1n < toStroops(usdc)) {
    throw new Error(`Refused: this invoice is worth ${fromStroops(owed)} USDC, less than the ${usdc} you asked for.`);
  }
  const provider = await contract.providerOf(nodeId);
  const deposit = (provider && (await contract.provider(provider))?.deposit) || 0n;
  if (deposit < owed + owed / 10n) throw new Error("Refused: no deposit covers this invoice.");
}

/** Before paying someone's invoice straight to their Stellar account: the invoice has to name that account. */
export async function checkPayingStraight(contract: ContractReader, offer: Offer, receiver: string | null): Promise<void> {
  await promiseFor(contract, offer, receiver);
}

/** What the signature on an invoice is worth to `receiver`. */
async function promiseFor(contract: ContractReader, { invoice, terms }: Offer, receiver: string | null) {
  const { msat, nodeId, descriptionHash } = await contract.invoice(invoice);
  const promise = readPromise(terms);
  if (promise?.contract !== contract.deployment.contract || descriptionHash !== termsHash(terms)) {
    throw new Error("Refused: the provider did not sign what this invoice is said to promise.");
  }
  if (promise.receiver !== receiver) throw new Error("Refused: this invoice promises the money to someone else.");
  return { owed: stroopsFor(msat, promise.msatPerUsdc), nodeId };
}
