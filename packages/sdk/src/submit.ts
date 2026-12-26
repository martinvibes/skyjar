import { rpc, scValToNative, type Transaction } from "@stellar/stellar-sdk";
import { StellarError } from "./errors";

export interface Submitted {
  hash: string;
  ledger: number;
  /** What the contract returned. */
  value: unknown;
}

const POLL_MS = 1_000;

/** Run a transaction without sending it. Throws `StellarError` if it would fail. */
export async function simulate(
  server: rpc.Server,
  transaction: Transaction,
): Promise<rpc.Api.SimulateTransactionSuccessResponse> {
  const result = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(result)) throw StellarError.from(result.error);
  return result;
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

  for (;;) {
    const found = await server.getTransaction(sent.hash);
    if (found.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      const value = found.returnValue ? scValToNative(found.returnValue) : null;
      return { hash: sent.hash, ledger: found.ledger, value };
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
