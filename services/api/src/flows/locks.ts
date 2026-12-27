import { calls, ContractError, fromStroops, StellarError, type Call } from "@skyjar/sdk";
import type { Config } from "../config";
import { unavailable } from "../errors";
import type { Provider } from "../money/provider";
import type { Chain } from "../stellar/chain";
import type { LockRow, Store } from "../store";
import { Flow } from "./flow";

/**
 * How long a lock lasts after its invoice, in blocks. A payer's wallet decides
 * how long a Lightning payment may hang, and hardly any allows more than a day.
 */
const LOCK_BLOCKS = 144;
const LEAST_LOCK_SECONDS = 2 * 3_600;
/** Below this, paying out of a lock could fail halfway. */
const SAFE_SECONDS = 10 * 60;
/** When to look at a lock again that was on its way to Stellar when the server stopped. */
const LOOK_AGAIN_MS = 60_000;

export interface NewLock {
  /** The Lightning payment hash. Whoever pays the invoice learns the secret behind it. */
  hash: string;
  receiver: string;
  amount: bigint;
  /** When the invoice runs out, in Unix seconds. */
  invoiceExpiresAt: number;
}

/**
 * USDC that the contract holds for someone before anyone is asked to pay. The
 * secret that pays the provider over Lightning is the one that releases it.
 */
export class Locks {
  readonly flow: Flow<LockRow>;

  constructor(
    private readonly config: Pick<Config, "blockSeconds" | "maxPayment">,
    private readonly store: Store,
    private readonly chain: Chain,
    private readonly provider: Pick<Provider, "ready">,
  ) {
    this.flow = new Flow(store.locks, {
      opening: (row) => this.open(row),
      open: (row) => this.takeBack(row),
    });
  }

  get(hash: string): LockRow | undefined {
    return this.store.locks.get(hash);
  }

  /** Lock USDC, and wait until the contract has it. */
  async create({ hash, receiver, amount, invoiceExpiresAt }: NewLock): Promise<LockRow> {
    this.checkRoom(receiver, amount);
    const now = Date.now();
    this.store.locks.insert({
      hash,
      state: "opening",
      receiver,
      amount: `${amount}`,
      deadline: invoiceExpiresAt + Math.max(LOCK_BLOCKS * this.config.blockSeconds, LEAST_LOCK_SECONDS),
      lock_tx: null,
      end_tx: null,
      problem: null,
      tries: 0,
      check_at: now + LOOK_AGAIN_MS,
      created_at: now,
      updated_at: now,
    });
    await this.flow.move(hash);
    const row = this.get(hash)!;
    if (row.state !== "open") throw unavailable("The USDC could not be locked just now. Try again, or ask without a lock.");
    return row;
  }

  /** Whether there is still time to pay out of a lock. */
  hasTime({ deadline }: LockRow): boolean {
    return deadline - Date.now() / 1_000 > SAFE_SECONDS;
  }

  /** The call that pays the receiver. */
  claimCall(preimage: string): Call {
    return calls.claimLock(this.chain.deployment, this.chain.address, preimage);
  }

  /** Ask the contract whether the receiver has been paid. */
  async wasClaimed(hash: string): Promise<boolean> {
    if ((await this.record(hash))?.state !== "claimed") return false;
    if (this.get(hash)?.state === "open") {
      this.store.locks.update(hash, { state: "claimed", check_at: null, updated_at: Date.now() });
    }
    return true;
  }

  /** One person, or a crowd that never pays, must not lock up all the USDC there is. */
  private checkRoom(receiver: string, amount: bigint): void {
    const locked = this.store.locks.find("state IN ('opening', 'open')");
    const total = (rows: LockRow[]) => rows.reduce((sum, row) => sum + BigInt(row.amount), 0n);
    const { maxPayment } = this.config;
    if (total(locked.filter((row) => row.receiver === receiver)) + amount > maxPayment) {
      throw unavailable(`You can have up to ${fromStroops(maxPayment)} USDC locked at once. Ask without a lock, or wait.`);
    }
    const all = total(locked);
    if (all + amount > (this.provider.ready().balance + all) / 2n) {
      throw unavailable("The provider cannot lock that much right now. Ask without a lock.");
    }
  }

  private async open(row: LockRow): Promise<Partial<LockRow>> {
    const { chain } = this;
    const { hash, receiver, deadline } = row;
    try {
      if (row.lock_tx) await chain.outcome(row.lock_tx, row.updated_at);
      else {
        const terms = { funder: chain.address, receiver, amount: BigInt(row.amount), hash, deadline };
        await chain.send(calls.lock(chain.deployment, terms), {
          onSend: (lock_tx) => this.store.locks.update(hash, { lock_tx, updated_at: Date.now() }),
        });
      }
    } catch (error) {
      if (!(error instanceof StellarError)) throw error;
      // A transaction can look lost and still have landed. The contract knows.
      if (!(await this.record(hash))) return { state: "failed", problem: error.message };
    }
    return { state: "open" };
  }

  private async takeBack({ hash, deadline }: LockRow): Promise<Partial<LockRow>> {
    const over = (deadline + 6) * 1_000; // the ledger has to be past the deadline too
    if (Date.now() < over) return { check_at: over };
    const { deployment, address } = this.chain;
    try {
      const { hash: end_tx } = await this.chain.send(calls.returnLock(deployment, address, hash));
      return { state: "returned", end_tx };
    } catch (error) {
      if (!(error instanceof StellarError) || error.code !== ContractError.AlreadySettled) throw error;
      return { state: (await this.wasClaimed(hash)) ? "claimed" : "returned" };
    }
  }

  private record(hash: string) {
    return this.chain.contract.lock(this.chain.address, hash);
  }
}
