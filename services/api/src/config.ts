import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { TESTNET, toStroops, type Deployment } from "@skyjar/sdk";
import { z } from "zod";

const seconds = z.coerce.number().int().positive();
const usdc = (standard: string) => z.string().default(standard).transform(toStroops);

/** Settings, all from the environment. `.env.example` explains each one. */
const Settings = z.object({
  PORT: z.coerce.number().default(8788),
  /** Where people open the app. Links, Lightning addresses and callbacks use it. */
  SKYJAR_SITE_URL: z.url().default("http://localhost:3000"),
  SKYJAR_DB: z.string().default(resolve(import.meta.dirname, "../../../.data/api.sqlite")),
  /** JSON written by `npm run deploy:contract`. Without it, the public testnet contract. */
  SKYJAR_DEPLOYMENT: z.string().optional(),

  SKYJAR_PROVIDER_SECRET: z.string().startsWith("S"),
  SKYJAR_LN_URL: z.url().default("http://127.0.0.1:8787"),
  SKYJAR_LN_TOKEN: z.string().optional(),
  /** Average time between Bitcoin blocks, to turn block heights into time. */
  SKYJAR_BLOCK_SECONDS: seconds.default(600),

  SKYJAR_FEE_BPS: z.coerce.number().int().min(0).max(1_000).default(50),
  SKYJAR_BOND: usdc("0.5"),
  SKYJAR_DEPOSIT: usdc("2000"),
  SKYJAR_MAX_PAYMENT: usdc("500"),
  SKYJAR_DEADLINE_SECONDS: seconds.default(48 * 60 * 60),
  /** Fix the price of a bitcoin in dollars, for tests. Without it, live prices. */
  SKYJAR_BTC_USD: z.coerce.number().positive().optional(),
  SKYJAR_NGN_PER_USD: z.coerce.number().positive().optional(),

  /** Test networks only: mints test USDC. */
  SKYJAR_ISSUER_SECRET: z.string().startsWith("S").optional(),
  /** Test networks only: a second Lightning node that plays everyone else. */
  SKYJAR_WALLET_URL: z.url().optional(),
  /** Where that node reaches the provider's node, as host:port. */
  SKYJAR_WALLET_PEER: z.string().default("127.0.0.1:9735"),
  /** Private test chain only: where the test wallet gets its first coins. */
  SKYJAR_BITCOIND_URL: z.url().optional(),
});

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  // An empty variable means "not set", which is how hosting dashboards leave them.
  const given = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const parsed = Settings.safeParse(given);
  if (!parsed.success) throw new Error(`Settings are not right:\n${z.prettifyError(parsed.error)}`);
  const settings = parsed.data;
  const site = new URL(settings.SKYJAR_SITE_URL);
  return {
    port: settings.PORT,
    siteUrl: site.origin,
    /** What comes after the @ in a Lightning address. */
    domain: site.host,
    database: settings.SKYJAR_DB,
    deployment: settings.SKYJAR_DEPLOYMENT ? readDeployment(settings.SKYJAR_DEPLOYMENT) : TESTNET,
    providerSecret: settings.SKYJAR_PROVIDER_SECRET,
    lightning: { url: settings.SKYJAR_LN_URL, token: settings.SKYJAR_LN_TOKEN },
    blockSeconds: settings.SKYJAR_BLOCK_SECONDS,
    feeBps: settings.SKYJAR_FEE_BPS,
    bond: settings.SKYJAR_BOND,
    deposit: settings.SKYJAR_DEPOSIT,
    maxPayment: settings.SKYJAR_MAX_PAYMENT,
    deadlineSeconds: settings.SKYJAR_DEADLINE_SECONDS,
    btcUsd: settings.SKYJAR_BTC_USD,
    ngnPerUsd: settings.SKYJAR_NGN_PER_USD,
    issuerSecret: settings.SKYJAR_ISSUER_SECRET,
    testWallet: settings.SKYJAR_WALLET_URL
      ? { url: settings.SKYJAR_WALLET_URL, token: settings.SKYJAR_LN_TOKEN, peer: settings.SKYJAR_WALLET_PEER }
      : undefined,
    bitcoindUrl: settings.SKYJAR_BITCOIND_URL,
  };
}

function readDeployment(path: string): Deployment {
  return JSON.parse(readFileSync(path, "utf8")) as Deployment;
}
