import { createHmac } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";

/**
 * Accounts that carry transactions. A Stellar account can only have one
 * transaction on its way at a time, so each transaction borrows an account of
 * its own. They pay network fees and never hold anyone's USDC.
 */
export class Channels {
  readonly keys: Keypair[];
  private readonly free: Keypair[];
  private readonly queue: ((channel: Keypair) => void)[] = [];

  /** The same owner and label always give the same accounts, so there is nothing to save. */
  constructor(owner: Keypair, label: string, count: number) {
    this.keys = Array.from({ length: count }, (_, index) => {
      const seed = createHmac("sha256", owner.rawSecretKey()).update(`skyjar:${label}:${index}`).digest();
      return Keypair.fromRawEd25519Seed(seed);
    });
    this.free = [...this.keys];
  }

  async use<T>(work: (channel: Keypair) => Promise<T>): Promise<T> {
    const channel = await this.borrow();
    try {
      return await work(channel);
    } finally {
      this.giveBack(channel);
    }
  }

  async borrow(): Promise<Keypair> {
    return this.free.shift() ?? new Promise((resolve) => this.queue.push(resolve));
  }

  giveBack(channel: Keypair): void {
    const next = this.queue.shift();
    if (next) next(channel);
    else this.free.push(channel);
  }
}
