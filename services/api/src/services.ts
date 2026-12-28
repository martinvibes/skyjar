import { createHmac } from "node:crypto";
import type { Config } from "./config";
import { Incomings } from "./flows/incoming";
import { Locks } from "./flows/locks";
import { Payments } from "./flows/payments";
import { Recipients } from "./flows/recipients";
import { LightningNode } from "./lightning/node";
import { Provider } from "./money/provider";
import { Rates } from "./money/rates";
import { Links } from "./people/links";
import { Names } from "./people/names";
import { Sessions } from "./people/session";
import { TestDollars } from "./sandbox/dollars";
import { Liquidity } from "./sandbox/liquidity";
import { Miner } from "./sandbox/miner";
import { PaidPrice } from "./sandbox/paid-price";
import { TestWallet } from "./sandbox/test-wallet";
import { Seal } from "./seal";
import { Chain } from "./stellar/chain";
import { Deposits } from "./stellar/deposits";
import { Wallets } from "./stellar/wallets";
import { Store } from "./store";

export type Services = ReturnType<typeof createServices>;

/** Build every part of the server. Nothing runs until `run` is called. */
export function createServices(config: Config) {
  const store = new Store(config.database, config.deployment.contract);
  const chain = new Chain(config.deployment, config.providerSecret);
  const wallets = new Wallets(chain);
  const dollars = config.deployment.network === "testnet" ? new TestDollars(chain) : null;
  const node = new LightningNode(config.lightning);
  const rates = new Rates(config);
  const provider = new Provider(chain, wallets, dollars, node, config);

  // Everything we sign for ourselves hangs off the provider's key, so there is one secret to keep.
  const secret = createHmac("sha256", chain.provider.rawSecretKey()).update("skyjar:seal").digest();
  const names = new Names(store, config.domain);
  const deposits = new Deposits(store, chain, names);
  const links = new Links(store, names, config.siteUrl);
  const sessions = new Sessions(secret, config.domain);
  const tickets = new Seal(secret, "lnurl");

  const testNode = config.testWallet ? new LightningNode(config.testWallet) : null;
  const testWallet = testNode && new TestWallet(testNode, store);
  const paidPrice = testWallet && new PaidPrice(testWallet, new Seal(secret, "paid price"));
  const liquidity =
    testNode && new Liquidity(node, testNode, config.testWallet!.peer, config.bitcoindUrl ? new Miner(config.bitcoindUrl) : null);

  const recipients = new Recipients(config.domain, store, chain, wallets, provider, names, links, testNode);
  const locks = new Locks(config, store, chain, provider);
  const incomings = new Incomings(config, store, chain, node, provider, wallets, rates, locks);
  const payments = new Payments(config, store, chain, node, provider, recipients, rates, incomings);

  async function run(): Promise<void> {
    if (liquidity) every(5_000, "liquidity", () => liquidity.tend());
    if (dollars) every(10_000, "test dollars", () => dollars.tend());
    every(3_000, "deposits", () => deposits.watch());
    await untilDone("provider", () => provider.start());
    console.log(`provider: ready as ${chain.address}`);
    every(10_000, "provider", () => provider.tend());
    every(1_000, "payments", () => payments.flow.tick());
    every(1_000, "locks", () => locks.flow.tick());
    every(1_000, "incoming", async () => {
      await incomings.watchNode();
      incomings.flow.tick();
    });
  }

  return {
    config,
    store,
    chain,
    wallets,
    dollars,
    rates,
    provider,
    names,
    links,
    sessions,
    tickets,
    testWallet,
    paidPrice,
    recipients,
    payments,
    incomings,
    run,
  };
}

/** Do something again and again, but never twice at the same time. */
function every(ms: number, what: string, work: () => Promise<void> | void): void {
  const report = reporter(what);
  const run = async () => {
    try {
      await work();
      report(null);
    } catch (error) {
      report(error);
    }
    setTimeout(run, ms).unref();
  };
  void run();
}

/** Other services may still be starting, so keep trying. */
async function untilDone(what: string, work: () => Promise<void>): Promise<void> {
  const report = reporter(what);
  for (let wait = 1_000; ; wait = Math.min(wait * 2, 30_000)) {
    try {
      return await work();
    } catch (error) {
      report(error);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

/** Logs a problem when it starts and when it is over, not every time it is met. */
function reporter(what: string): (error: unknown) => void {
  let last = "";
  return (error) => {
    const problem = error === null ? "" : error instanceof Error ? error.message : String(error);
    if (problem !== last) console.error(`${what}: ${problem || "working again"}`);
    last = problem;
  };
}
