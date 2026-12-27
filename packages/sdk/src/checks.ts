import { TransactionBuilder } from "@stellar/stellar-sdk";
import type { Incoming } from "./api";
import type { ContractReader, InvoiceRecord } from "./contract";
import type { Deployment } from "./deployment";
import { fromStroops, stroopsFor, toStroops } from "./money";
import { readPromise, termsHash } from "./terms";

/*
 * The API makes the invoices and the transactions, and says whose they are.
 * These checks compare that with what the provider signed and with what the
 * contract holds, so a wrong or dishonest API cannot send money elsewhere.
 */

type Offer = Pick<Incoming, "invoice" | "terms" | "amount" | "lock">;

/** A deposit that can leave sooner than this answers for nothing. */
const LEAST_NOTICE_SECONDS = 24 * 3_600;
/** A Lightning payment can arrive late and be held for a while. The lock has to outlast that. */
const LEAST_LOCK_SECONDS = 3_600;

/**
 * Before showing an invoice to a payer: the money for it is `receiver`'s.
 * Either the contract already holds it, or a provider has signed for it and has
 * a deposit that covers it. Returns the invoice's payment hash.
 */
export async function checkReceiving(
  contract: ContractReader,
  offer: Offer,
  receiver: string,
  usdc = offer.amount,
): Promise<string> {
  const facts = await contract.invoice(offer.invoice);
  const worth = offer.lock
    ? await lockedFor(contract, facts, receiver)
    : await coveredFor(contract, facts, offer.terms, receiver);
  for (const amount of [usdc, offer.amount]) {
    // The rate is a whole number, so the promise can be a hair below what was asked for.
    if (worth + worth / 100_000n + 1n >= toStroops(amount)) continue;
    throw new Error(`Refused: this invoice is worth ${fromStroops(worth)} USDC, less than the ${amount} you asked for.`);
  }
  return facts.paymentHash;
}

/** Before paying someone's invoice straight to their Stellar account: the invoice has to be for that account. */
export async function checkPayingStraight(contract: ContractReader, offer: Offer, receiver: string): Promise<void> {
  const facts = await contract.invoice(offer.invoice);
  if (offer.lock) await lockFor(contract, facts, receiver);
  else promiseFor(contract, facts, offer.terms, receiver);
}

/** Before signing the transaction that opens a wallet: it opens that wallet, and does nothing else. */
export function checkOpening(transaction: string, owner: string, deployment: Deployment): void {
  const { source, operations } = parse(transaction, deployment.networkPassphrase);
  const isFine = operations.every((operation) => {
    const isOwners = operation.source === owner;
    switch (operation.type) {
      case "beginSponsoringFutureReserves":
        return !isOwners && operation.sponsoredId === owner;
      case "createAccount":
        return !isOwners && operation.destination === owner;
      case "changeTrust":
        return isOwners && String(operation.line) === `USDC:${deployment.issuer}`;
      case "endSponsoringFutureReserves":
        return isOwners;
      default:
        return false;
    }
  });
  // An operation without a source of its own acts for the transaction's.
  if (source === owner || !isFine) throw new Error("Refused to sign: this does more than open your wallet.");
}

function parse(transaction: string, networkPassphrase: string) {
  const parsed = TransactionBuilder.fromXdr(transaction, networkPassphrase);
  if ("innerTransaction" in parsed) throw new Error("Refused to sign: this is not the transaction we asked for.");
  return parsed;
}

/** What the contract already holds for `receiver`, until the payer's receipt is shown. */
async function lockedFor(contract: ContractReader, facts: InvoiceRecord, receiver: string): Promise<bigint> {
  const { amount, deadline, state } = await lockFor(contract, facts, receiver);
  if (state !== "open") throw new Error("Refused: the USDC for this invoice is not there any more.");
  if (deadline < facts.expiresAt + LEAST_LOCK_SECONDS) throw new Error("Refused: the USDC is not locked for long enough.");
  return amount;
}

async function lockFor(contract: ContractReader, { nodeId, paymentHash }: InvoiceRecord, receiver: string) {
  const provider = await contract.providerOf(nodeId);
  const lock = provider && (await contract.lock(provider, paymentHash));
  if (!lock) throw new Error("Refused: the contract holds no USDC for this invoice.");
  if (lock.receiver !== receiver) throw new Error("Refused: the USDC for this invoice is locked for someone else.");
  return lock;
}

/** What a provider has signed for, as long as its deposit covers it. */
async function coveredFor(contract: ContractReader, facts: InvoiceRecord, terms: string, receiver: string): Promise<bigint> {
  const owed = stroopsFor(facts.msat, promiseFor(contract, facts, terms, receiver).msatPerUsdc);
  const provider = await contract.providerOf(facts.nodeId);
  const record = provider && (await contract.provider(provider));
  if (!record || record.deposit < owed + owed / 10n) throw new Error("Refused: no deposit covers this invoice.");
  if (record.leaveAfter > 0 && record.leaveAfter < Date.now() / 1_000 + LEAST_NOTICE_SECONDS) {
    throw new Error("Refused: the provider is leaving and can take its deposit along.");
  }
  return owed;
}

function promiseFor(contract: ContractReader, facts: InvoiceRecord, terms: string, receiver: string) {
  const promise = readPromise(terms);
  if (promise?.contract !== contract.deployment.contract || facts.descriptionHash !== termsHash(terms)) {
    throw new Error("Refused: the provider did not sign what this invoice is said to promise.");
  }
  if (promise.receiver !== receiver) throw new Error("Refused: this invoice promises the money to someone else.");
  return promise;
}
