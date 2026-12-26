import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));

function loadDeployment(): Record<string, string | number | null> {
  try {
    const path = resolve(here, "../../../deployments/testnet.json");
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return {};
  }
}

const deployment = loadDeployment();
const env = process.env;

/**
 * A secret from the environment, or from the Stellar CLI keystore by key name
 * (`stellar keys secret <name>`) so local dev never has to put keys in env
 * files or shell history.
 */
function secret(envName: string, keyNameEnv: string): string {
  if (env[envName]) return env[envName] as string;
  const name = env[keyNameEnv];
  if (!name) return "";
  try {
    return execFileSync("stellar", ["keys", "secret", name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

export const config = {
  port: Number(env.PORT ?? 8788),
  publicUrl: env.SKYJAR_PUBLIC_URL ?? `http://localhost:${env.PORT ?? 8788}`,
  domain: env.SKYJAR_DOMAIN ?? "localhost",
  rpcUrl: env.SKYJAR_RPC_URL ?? String(deployment.rpcUrl ?? "https://soroban-testnet.stellar.org"),
  networkPassphrase:
    env.SKYJAR_NETWORK_PASSPHRASE ?? String(deployment.networkPassphrase ?? "Test SDF Network ; September 2015"),
  contractId: env.SKYJAR_CONTRACT_ID ?? String(deployment.skyjarContract ?? ""),
  tokenId: env.SKYJAR_TOKEN_ID ?? String(deployment.usdcToken ?? ""),
  usdcIssuer: env.SKYJAR_USDC_ISSUER ?? String(deployment.usdcIssuer ?? ""),
  /** 1 USDC = 10^7 stroops */
  usdcDecimals: 7,
  provider: {
    name: env.SKYJAR_PROVIDER_NAME ?? "skyjar-1",
    /** Stellar secret of the provider operator. Server-side only. */
    stellarSecret: secret("SKYJAR_PROVIDER_SECRET", "SKYJAR_PROVIDER_KEY"),
    /** Compressed hex pubkey of the provider's Lightning node. */
    nodePubkey: env.SKYJAR_PROVIDER_NODE_PUBKEY ?? "",
    controlUrl: env.SKYJAR_PROVIDER_URL ?? "http://127.0.0.1:8787",
    feeBps: Number(env.SKYJAR_FEE_BPS ?? 50),
    bondUsdc: env.SKYJAR_BOND_USDC ?? "0.5",
    /** Seconds the payer's USDC stays locked before anyone can refund it. */
    deadlineSeconds: Number(env.SKYJAR_DEADLINE_SECONDS ?? 86_400),
  },
  /**
   * Test-mode price override: millisatoshis per 1 USDC.
   * When unset, quotes use the live BTC/USD median of two public sources.
   */
  msatPerUsdcOverride: env.SKYJAR_MSAT_PER_USDC ? Number(env.SKYJAR_MSAT_PER_USDC) : undefined,
  /** Live-rate safety: refuse to quote if the two sources differ by more than this. */
  maxRateSpreadBps: Number(env.SKYJAR_MAX_RATE_SPREAD_BPS ?? 100),
  quoteTtlSeconds: Number(env.SKYJAR_QUOTE_TTL_SECONDS ?? 45),
  topup: {
    /** "sandbox" = Reloadly test mode (no real airtime). "off" disables. */
    mode: env.SKYJAR_TOPUP_MODE ?? "sandbox",
  },
  cashout: {
    /** Paycrest cash-out is designed and stubbed; see docs/CASHOUT.md. */
    mode: env.SKYJAR_CASHOUT_MODE ?? "planned",
    paycrestBaseUrl: env.PAYCREST_BASE_URL ?? "https://api.paycrest.io",
  },
  /** Test USDC issuer secret; enables the sandbox faucet. Never commit it. */
  issuerSecret: secret("SKYJAR_ISSUER_SECRET", "SKYJAR_ISSUER_KEY"),
  stateFile: env.SKYJAR_STATE_FILE ?? "",
};
