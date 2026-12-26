import { Account, rpc, scValToNative, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { toOperation, type Call } from "./calls";
import { StellarError } from "./errors";

export interface Submitted {
  hash: string;
  ledger: number;
  /** What the contract returned. */
  value: unknown;
}

const POLL_MS = 1_000;
/** Trying something out needs a source account but not a real one. */
const NOBODY = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

/** Run a transaction without sending it. Throws `StellarError` if it would fail. */
export async function simulate(
  server: rpc.Server,
  transaction: Transaction,
): Promise<rpc.Api.SimulateTransactionSuccessResponse> {
  const result = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(result)) throw StellarError.from(result.error);
  return result;
}

/** Try a call out: what it would return, and who would have to sign for it. */
export function tryCall(server: rpc.Server, networkPassphrase: string, call: Call) {
  const transaction = new TransactionBuilder(new Account(NOBODY, "0"), { fee: "100", networkPassphrase })
    .addOperation(toOperation(call))
    .setTimeout(60)
    .build();
  return simulate(server, transaction);
}

/**
 * Send a signed transaction and wait for the outcome. A `StellarError` means it
 * did not happen and cannot happen later. Any other error means we do not know.
 */
export async function submit(server: rpc.Server, transaction: Transaction): Promise<Submitted> {
  const lastChance = Number(transaction.timeBounds?.maxTime ?? 0);
  if (lastChance === 0) throw new Error("a transaction without a time limit could land at any time");

  const sent = await server.sendTransaction(transaction);
  if (sent.status === "ERROR") {
    throw new StellarError(`Stellar did not accept the transaction (${sent.errorResult?.result.type ?? "unknown"}).`);
  }
  if (sent.status === "TRY_AGAIN_LATER") throw new StellarError("Stellar is busy. Try again in a moment.");
  return outcome(server, sent.hash, lastChance);
}

/** Wait for a transaction that was sent earlier and is not valid after `lastChance` (Unix seconds). */
export async function outcome(server: rpc.Server, hash: string, lastChance: number): Promise<Submitted> {
  for (;;) {
    const found = await server.getTransaction(hash);
    if (found.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      const value = found.returnValue ? scValToNative(found.returnValue) : null;
      return { hash, ledger: found.ledger, value };
    }
    if (found.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new StellarError("The transaction failed on Stellar. Nothing was moved.");
    }
    if (Number(found.latestLedgerCloseTime) > lastChance) {
      throw new StellarError("Stellar did not take the transaction in time. Nothing was moved.");
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
