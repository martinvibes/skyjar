import { calls, joinMessage, openAccount, StellarError, termsHash, type ProviderRecord } from "@skyjar/sdk";
import { Operation } from "@stellar/stellar-sdk";
import type { Config } from "../config";
import { unavailable } from "../errors";
import type { LightningNode, NodeStatus } from "../lightning/node";
import type { TestDollars } from "../sandbox/dollars";
import type { Chain } from "../stellar/chain";
import type { Wallets } from "../stellar/wallets";

/** XLM each channel starts with, for fees. */
const CHANNEL_XLM = "100";
/** How many of the largest payments it should be able to make in a row. */
const PAYMENTS_AT_HAND = 10n;
/** How long the last good look counts. One lost answer should not close the shop. */
const GOOD_FOR_MS = 60_000;
/** The contract adds a tenth on top of what a cheated receiver is owed. */
const withPenalty = (deposit: bigint) => (deposit * 10n) / 11n;

export interface ProviderState {
  record: ProviderRecord;
  balance: bigint;
  node: NodeStatus;
  /** The most it can pay out over Lightning at once. */
  canPayMsat: number;
  /** The most it can take in over Lightning at once. */
  canTakeMsat: number;
}

/**
 * The provider this server runs: its deposit in the contract, its USDC, and its
 * Lightning node.
 */
export class Provider {
  private known: ProviderState | null = null;
  private knownAt = 0;
  private problem = "The provider is starting up. Try again in a moment.";

  constructor(
    private readonly chain: Chain,
    private readonly wallets: Wallets,
    private readonly dollars: TestDollars | null,
    private readonly node: LightningNode,
    private readonly config: Pick<Config, "deposit" | "maxPayment">,
  ) {}

  /** Null while it cannot work. */
  get state(): ProviderState | null {
    return this.known;
  }

  /** What it can do right now. Throws if it cannot work. */
  ready(): ProviderState {
    if (!this.known) throw unavailable(this.problem);
    return this.known;
  }

  /** The most USDC it can promise a receiver and still be held to it by its deposit. */
  mostToDeliver(): bigint {
    const { record, balance } = this.ready();
    return [withPenalty(record.deposit), balance, this.config.maxPayment].reduce((a, b) => (a < b ? a : b));
  }

  /** Get everything in place. Safe to run again: it only does what is missing. */
  async start(): Promise<void> {
    const { contract, address } = this.chain;
    await this.openAccounts();
    await this.wallets.openOwn();
    await this.buyIfLow(await contract.balance(address));
    if (!(await contract.provider(address))) await this.join();
    await this.tend();
  }

  /** Look at everything again, and fill up what has run low. Throws if something is wrong. */
  async tend(): Promise<void> {
    await this.refresh();
    const { record, balance } = this.ready();
    const missing = record.leaveAfter > 0 ? 0n : this.config.deposit - record.deposit;
    const bought = await this.buyIfLow(balance);
    if (missing > 0n) await this.chain.send(calls.topUp(this.chain.deployment, this.chain.address, missing));
    if (bought || missing > 0n) await this.refresh();
  }

  private async refresh(): Promise<void> {
    try {
      const { contract, address } = this.chain;
      const [record, balance, node] = await Promise.all([
        contract.provider(address),
        contract.balance(address),
        this.node.status(),
      ]);
      if (!record) throw new Error("the provider has not joined the contract");
      if (record.nodeId !== node.node_id) throw new Error("the provider joined with a different Lightning node");
      const usable = node.channels.filter((channel) => channel.usable);
      this.known = {
        record,
        balance,
        node,
        canPayMsat: Math.max(0, ...usable.map((channel) => channel.can_send_msat)),
        canTakeMsat: Math.max(0, ...usable.map((channel) => channel.can_receive_msat)),
      };
      this.knownAt = Date.now();
    } catch (error) {
      if (Date.now() - this.knownAt > GOOD_FOR_MS) {
        this.known = null;
        this.problem = "The provider is not available right now. Nothing was moved.";
      }
      throw error;
    }
  }

  private async openAccounts(): Promise<void> {
    const { chain, wallets } = this;
    if (!(await wallets.exists(chain.address))) await openAccount(chain.server, chain.address);

    const keys = [...chain.channels.keys, ...wallets.channels.keys].map((key) => key.publicKey());
    const known = await Promise.all(keys.map((key) => wallets.exists(key)));
    const missing = keys.filter((_, index) => !known[index]);
    if (missing.length === 0) return;
    const create = missing.map((destination) =>
      Operation.createAccount({ destination, startingBalance: CHANNEL_XLM }),
    );
    await chain.launch(await chain.draft(chain.provider, create), [chain.provider]);
  }

  /** Test networks only. Anywhere else, whoever runs the provider sends it USDC. */
  private async buyIfLow(balance: bigint): Promise<boolean> {
    const { deposit, maxPayment } = this.config;
    const enough = deposit + PAYMENTS_AT_HAND * maxPayment;
    if (!this.dollars || balance >= enough / 2n) return false;
    await this.dollars.buy(this.chain.address, enough - balance);
    return true;
  }

  private async join(): Promise<void> {
    const { chain } = this;
    const { deployment, address } = chain;
    // The node signs the provider's address, so nobody can join with a node that is not theirs.
    const proof = await this.node.invoice({
      msat: 1_000,
      expirySeconds: 3_600,
      descriptionHash: termsHash(joinMessage(deployment.contract, address)),
    });
    try {
      const { hash } = await chain.send(calls.join(deployment, address, proof.invoice, this.config.deposit));
      console.log(`provider: joined the contract in ${hash}`);
    } catch (error) {
      if (error instanceof StellarError) throw new Error(`the provider could not join: ${error.message}`);
      throw error;
    }
  }
}
