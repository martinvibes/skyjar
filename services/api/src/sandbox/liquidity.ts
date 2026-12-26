import type { LightningNode, NodeStatus } from "../lightning/node";

/** About as big as a channel can be without both sides agreeing to more. */
const CHANNEL_SATS = 16_000_000;
/** Kept back for the fee that opens the channel. */
const RESERVE_SATS = 100_000;
/** Money moves across when either side can send less than this share. */
const LOW_SHARE = 0.25;

/**
 * Test networks only: keeps a channel open between the test wallet and the
 * provider, with money on both sides, so payments can go either way.
 */
export class Liquidity {
  private asked = false;

  constructor(
    private readonly provider: LightningNode,
    private readonly wallet: LightningNode,
    private readonly settings: { peer: string; bitcoindUrl?: string },
  ) {}

  async tend(): Promise<void> {
    const [provider, wallet] = await Promise.all([this.provider.status(), this.wallet.status()]);
    const shared = wallet.channels.filter((channel) => channel.peer === provider.node_id);
    if (shared.length === 0) return this.open(provider, wallet);
    if (shared.every((channel) => channel.usable)) await this.balance(provider, wallet);
  }

  private async open(provider: NodeStatus, wallet: NodeStatus): Promise<void> {
    const sats = Math.min(CHANNEL_SATS, wallet.onchain_sats - RESERVE_SATS);
    if (sats < CHANNEL_SATS / 100) return this.askForCoins();
    console.log(`liquidity: opening a channel of ${sats} sats`);
    const half = Math.floor(sats / 2) * 1_000;
    await this.wallet.openChannel({ nodeId: provider.node_id, address: this.settings.peer }, sats, half);
  }

  /** On our own chain the miner pays. Anywhere else, a person has to. */
  private async askForCoins(): Promise<void> {
    if (this.asked) return;
    const address = await this.wallet.newAddress();
    if (this.settings.bitcoindUrl) await sendCoins(this.settings.bitcoindUrl, address);
    else console.log(`liquidity: send test bitcoin to ${address} to open the first channel`);
    this.asked = true;
  }

  private async balance(provider: NodeStatus, wallet: NodeStatus): Promise<void> {
    const ours = total(provider);
    const theirs = total(wallet);
    const missing = Math.floor(Math.abs(ours - theirs) / 2);
    if (Math.min(ours, theirs) >= (ours + theirs) * LOW_SHARE) return;
    const [from, to] = ours > theirs ? [this.provider, this.wallet] : [this.wallet, this.provider];
    const { invoice } = await to.invoice({ msat: missing, expirySeconds: 600, description: "Balance" });
    console.log(`liquidity: moving ${Math.floor(missing / 1_000)} sats across`);
    await from.pay(invoice);
  }
}

const total = (node: NodeStatus) => node.channels.reduce((sum, channel) => sum + channel.can_send_msat, 0);

/** Have the miner of our private chain send one bitcoin. */
async function sendCoins(bitcoindUrl: string, address: string): Promise<void> {
  const url = new URL(bitcoindUrl);
  const login = Buffer.from(`${url.username}:${url.password}`).toString("base64");
  const reply = await fetch(`${url.origin}/wallet/miner`, {
    method: "POST",
    headers: { authorization: `Basic ${login}` },
    body: JSON.stringify({ method: "sendtoaddress", params: [address, 1] }),
  });
  if (!reply.ok) throw new Error(`the miner did not send coins: ${await reply.text()}`);
}
