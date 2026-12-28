/**
 * Run all of Skyjar on this machine: a private Bitcoin chain, the provider's
 * Lightning node, a second node that plays everyone else's wallet, the API and
 * the site, on http://localhost:3000.
 *
 *   npm run stack                       everything
 *   npm run stack -- provider wallet    only some of it
 *
 * Needs bitcoind and Rust. Without them, `docker compose up --build` does the
 * same. The first run makes a test key and a contract of its own. Settings come
 * from `.env`, except the ones below, which make the parts fit together.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const LIGHTNING = resolve(ROOT, "services/lightning");
const data = (name: string) => resolve(ROOT, ".data", name);

const wanted = process.argv.slice(2);
for (const file of [".env", ".env.local"]) loadEnvFile(resolve(ROOT, file));
if (!process.env.SKYJAR_PROVIDER_SECRET && (wanted.length === 0 || wanted.includes("api"))) {
  run("npm", ["run", "deploy:contract"], ROOT);
  loadEnvFile(resolve(ROOT, ".env.local"));
}
const DEPLOYMENT = data("deployment.json");
const ownContract = existsSync(DEPLOYMENT);

const lightning = (name: string, http: number, listen: number) => ({
  command: [resolve(LIGHTNING, "target/debug/skyjar-lightning")],
  env: {
    SKYJAR_LN_DIR: data(name),
    SKYJAR_LN_NETWORK: "regtest",
    SKYJAR_LN_HTTP: `127.0.0.1:${http}`,
    SKYJAR_LN_LISTEN: `127.0.0.1:${listen}`,
    SKYJAR_LN_ALIAS: `skyjar-${name}`,
    SKYJAR_BITCOIND_HOST: "127.0.0.1",
  },
});

const services: Record<string, { command: string[]; env: Record<string, string>; cwd?: string }> = {
  bitcoind: {
    command: [resolve(ROOT, "services/bitcoind/start.sh")],
    env: { SKYJAR_BITCOIND_DIR: data("bitcoind"), SKYJAR_BLOCK_SECONDS: "30" },
  },
  provider: lightning("provider", 8787, 9735),
  wallet: lightning("wallet", 8789, 9736),
  api: {
    command: ["npx", "tsx", "watch", "--clear-screen=false", "src/index.ts"],
    cwd: resolve(ROOT, "services/api"),
    env: {
      ...(ownContract && { SKYJAR_DEPLOYMENT: DEPLOYMENT }),
      PORT: "8788",
      SKYJAR_DB: data("api.sqlite"),
      SKYJAR_BLOCK_SECONDS: "30",
      SKYJAR_WALLET_URL: "http://127.0.0.1:8789",
      SKYJAR_WALLET_PEER: "127.0.0.1:9735",
      SKYJAR_BITCOIND_URL: "http://skyjar:skyjar@127.0.0.1:18443",
    },
  },
  web: {
    command: ["npx", "next", "dev"],
    cwd: resolve(ROOT, "apps/web"),
    env: {
      ...(ownContract && { NEXT_PUBLIC_SKYJAR_DEPLOYMENT: readFileSync(DEPLOYMENT, "utf8") }),
      PORT: "3000",
      SKYJAR_API_URL: "http://127.0.0.1:8788",
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    },
  },
};

const names = wanted.length > 0 ? wanted : Object.keys(services);
const unknown = names.filter((name) => !(name in services));
if (unknown.length > 0) {
  console.error(`Unknown: ${unknown.join(", ")}. Choose from ${Object.keys(services).join(", ")}.`);
  process.exit(1);
}

if (names.includes("provider") || names.includes("wallet")) run("cargo", ["build"], LIGHTNING);

const running: ChildProcess[] = [];
for (const name of names) {
  const { command, env, cwd } = services[name]!;
  const child = spawn(command[0]!, command.slice(1), { cwd: cwd ?? ROOT, env: { ...process.env, ...env } });
  const label = name.padEnd(9);
  const print = (chunk: Buffer) => {
    for (const line of chunk.toString().split("\n")) if (line.trim()) console.log(`${label}${line}`);
  };
  child.stdout.on("data", print);
  child.stderr.on("data", print);
  child.on("exit", (code) => {
    console.log(`${label}stopped${code ? ` with code ${code}` : ""}`);
    stop();
  });
  running.push(child);
}

function stop() {
  for (const child of running) if (child.exitCode === null) child.kill("SIGTERM");
}

/** Something that has to finish before anything can start. */
function run(command: string, args: string[], cwd: string) {
  if (spawnSync(command, args, { cwd, stdio: "inherit" }).status !== 0) process.exit(1);
}

function loadEnvFile(path: string) {
  if (existsSync(path)) process.loadEnvFile(path);
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
