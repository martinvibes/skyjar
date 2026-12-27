import type { LightningNode, NodeStatus } from "../lightning/node";
import type { Miner } from "./miner";

/** About as big as a channel can be without both sides agreeing to more. */
const CHANNEL_SATS = 16_000_000;
/** Kept back for the fee that opens the channel. */
const RESERVE_SATS = 100_000;
/** Money moves across when either side can send less than this share. */
const LOW_SHARE = 0.25;
/** Blocks a new channel has to be buried under before the nodes use it. */
const CONFIRMATIONS = 6;
/** Time for money that was moved to show up on the other side, before looking again. */
const SETTLE_MS = 60_000;

/**
 * Test networks only: keeps a channel open between the test wallet and the
 * provider, with money on both sides, so payments can go either way.
 */
export class Liquidity {
  private asked = false;
  private movedAt = 0;

  constructor(
    private readonly provider: LightningNode,
    private readonly wallet: LightningNode,
    /** Where the wallet's node finds the provider's. */
    private readonly peer: string,
    /** Only on a chain of our own. */
    private readonly miner: Miner | null,
  ) {}

  async tend(): Promise<void> {
    const [provider, wallet] = await Promise.all([this.provider.status(), this.wallet.status()]);
    const shared = wallet.channels.filter((channel) => channel.peer === provider.node_id);
    if (shared.length === 0) return this.open(provider, wallet);
    if (shared.every((channel) => channel.usable)) return this.balance(provider, wallet);
    // Nobody else uses our own chain, so there is no reason to wait for its next block.
    await this.miner?.mine(CONFIRMATIONS);
  }

  private async open(provider: NodeStatus, wallet: NodeStatus): Promise<void> {
    const sats = Math.min(CHANNEL_SATS, wallet.onchain_sats - RESERVE_SATS);
    if (sats < CHANNEL_SATS / 100) return this.askForCoins();
    console.log(`liquidity: opening a channel of ${sats} sats`);
    const half = Math.floor(sats / 2) * 1_000;
    await this.wallet.openChannel({ nodeId: provider.node_id, address: this.peer }, sats, half);
  }

  /** On our own chain the miner pays. Anywhere else, a person has to. */
  private async askForCoins(): Promise<void> {
    if (this.asked) return;
    const address = await this.wallet.newAddress();
    if (this.miner) await this.miner.send(address, 1);
    else console.log(`liquidity: send test bitcoin to ${address} to open the first channel`);
    this.asked = true;
  }

  private async balance(provider: NodeStatus, wallet: NodeStatus): Promise<void> {
    const ours = total(provider);
    const theirs = total(wallet);
    const missing = Math.floor(Math.abs(ours - theirs) / 2);
    if (Math.min(ours, theirs) >= (ours + theirs) * LOW_SHARE || Date.now() - this.movedAt < SETTLE_MS) return;
    this.movedAt = Date.now();
    const [from, to] = ours > theirs ? [this.provider, this.wallet] : [this.wallet, this.provider];
    const { invoice } = await to.invoice({ msat: missing, expirySeconds: 600, description: "Balance" });
    console.log(`liquidity: moving ${Math.floor(missing / 1_000)} sats across`);
    await from.pay(invoice);
  }
}

const total = (node: NodeStatus) => node.channels.reduce((sum, channel) => sum + channel.can_send_msat, 0);
