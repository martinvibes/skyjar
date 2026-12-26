/**
 * Everything behind the site, on Railway. The site itself runs on Vercy.
 *
 *   railway config plan      what would change
 *   railway config apply     change it
 *
 * Only `api` has a public address. It reaches the others over the project's
 * private network. `docker-compose.yml` runs the same images on one machine.
 */
import { defineRailway, github, preserve, project, service, volume } from "railway/iac";

const SITE = "https://skyjar.vercy.fun";
const REPO = "martinvibes/skyjar";
/** Virginia, next to Vercy's servers. */
const REGION = "us-east4-eqdc4a";
/** Between blocks on our private Bitcoin test chain. */
const BLOCK_SECONDS = "60";

/** A value that Railway fills in from another service. */
const from = (name: string, variable: string) => `\${{${name}.${variable}}}`;
const host = (name: string) => from(name, "RAILWAY_PRIVATE_DOMAIN");

/** One copy of a service, with a disk that outlives deployments. */
const kept = (name: string) => ({
  replicas: { [REGION]: 1 },
  volumeMounts: { "/data": volume(`${name}-data`, { region: REGION, sizeMB: 1024 }) },
  // Time to save channels and databases before the process ends.
  deploy: { restartPolicyType: "ALWAYS" as const, drainingSeconds: 30 },
});
/** Railway mounts disks as root, and the images run as an ordinary user. */
const CAN_USE_DISK = { RAILWAY_RUN_UID: "0" };

const bitcoind = service("bitcoind", {
  ...kept("bitcoind"),
  source: github(REPO, { branch: "main", rootDirectory: "services/bitcoind" }),
  build: { builder: "DOCKERFILE", watchPatterns: ["services/bitcoind/**"] },
  env: {
    ...CAN_USE_DISK,
    SKYJAR_BLOCK_SECONDS: BLOCK_SECONDS,
    SKYJAR_BITCOIND_PASSWORD: { generator: "${{secret(32)}}" },
  },
});

const lightning = (name: string) =>
  service(name, {
    ...kept(name),
    source: github(REPO, { branch: "main", rootDirectory: "services/lightning" }),
    build: { builder: "DOCKERFILE", watchPatterns: ["services/lightning/**"] },
    healthcheck: "/health",
    env: {
      ...CAN_USE_DISK,
      PORT: "8787",
      SKYJAR_LN_NETWORK: "regtest",
      SKYJAR_LN_ALIAS: `skyjar-${name}`,
      SKYJAR_LN_TOKEN: from("api", "SKYJAR_LN_TOKEN"),
      SKYJAR_BITCOIND_HOST: host("bitcoind"),
      SKYJAR_BITCOIND_PASSWORD: from("bitcoind", "SKYJAR_BITCOIND_PASSWORD"),
    },
  });

const api = service("api", {
  ...kept("api"),
  source: github(REPO, { branch: "main" }),
  build: {
    builder: "DOCKERFILE",
    dockerfilePath: "services/api/Dockerfile",
    watchPatterns: ["services/api/**", "packages/sdk/**", "package-lock.json"],
  },
  healthcheck: "/health",
  env: {
    ...CAN_USE_DISK,
    PORT: "8788",
    SKYJAR_SITE_URL: SITE,
    // Testnet keys, set once by hand: railway variable set NAME --stdin
    SKYJAR_PROVIDER_SECRET: preserve(),
    SKYJAR_ISSUER_SECRET: preserve(),
    SKYJAR_BLOCK_SECONDS: BLOCK_SECONDS,
    SKYJAR_LN_TOKEN: { generator: "${{secret(48)}}" },
    SKYJAR_LN_URL: `http://${host("provider")}:8787`,
    SKYJAR_WALLET_URL: `http://${host("wallet")}:8787`,
    SKYJAR_WALLET_PEER: `${host("provider")}:9735`,
    SKYJAR_BITCOIND_URL: `http://skyjar:${from("bitcoind", "SKYJAR_BITCOIND_PASSWORD")}@${host("bitcoind")}:18443`,
  },
});

export default defineRailway(() =>
  project("skyjar", { resources: [bitcoind, lightning("provider"), lightning("wallet"), api] }),
);
