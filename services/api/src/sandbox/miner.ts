/** The miner of our own private Bitcoin chain. It has all the coins, and makes blocks when asked. */
export class Miner {
  private readonly url: string;
  private readonly login: string;

  /** `http://user:password@host:port` of the bitcoind that holds the mining wallet. */
  constructor(bitcoindUrl: string) {
    const { origin, username, password } = new URL(bitcoindUrl);
    this.url = `${origin}/wallet/miner`;
    this.login = Buffer.from(`${username}:${password}`).toString("base64");
  }

  /** Send bitcoin, and put it in a block right away. */
  async send(address: string, bitcoin: number): Promise<void> {
    await this.ask("sendtoaddress", [address, bitcoin]);
    await this.mine(1);
  }

  async mine(blocks: number): Promise<void> {
    await this.ask("generatetoaddress", [blocks, await this.ask("getnewaddress", [])]);
  }

  private async ask(method: string, params: unknown[]): Promise<unknown> {
    const reply = await fetch(this.url, {
      method: "POST",
      headers: { authorization: `Basic ${this.login}` },
      body: JSON.stringify({ method, params }),
    });
    if (!reply.ok) throw new Error(`the miner could not ${method}: ${await reply.text()}`);
    return ((await reply.json()) as { result: unknown }).result;
  }
}
