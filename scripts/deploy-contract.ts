/**
 * Put the Skyjar contract and its test USDC on Stellar testnet.
 *
 *   npm run deploy:contract -- [output file, default .data/deployment.json]
 *
 * Needs no keys: it makes the ones that are missing and saves them in
 * `.env.local`, which git ignores, or in the file named by SKYJAR_KEYS_FILE.
 * Nothing here can change a contract after it is created, because the contract
 * has no admin.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Address, Asset, Keypair, Operation, rpc, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { arg, sha256, simulate, stellarServer, submit, TESTNET, toHex, type Deployment } from "@skyjar/sdk";

const ROOT = resolve(import.meta.dirname, "..");
const WASM = resolve(ROOT, "contracts/target/wasm32v1-none/release/skyjar.wasm");
const KEYS_FILE = resolve(ROOT, process.env.SKYJAR_KEYS_FILE ?? ".env.local");
const SEVEN_DAYS = 7 * 24 * 60 * 60;

const { networkPassphrase, rpcUrl } = TESTNET;
const server = stellarServer(rpcUrl);

const issuer = key("SKYJAR_ISSUER_SECRET");
const provider = key("SKYJAR_PROVIDER_SECRET");
await Promise.all([fund(issuer), fund(provider)]);

const usdc = new Asset("USDC", issuer.publicKey());
const token = usdc.contractId(networkPassphrase);
if (!(await exists(token))) await run(Operation.createStellarAssetContract({ asset: usdc }));
console.log(`test USDC   ${token}`);

const wasmHash = await uploadedWasm();
const contract = await run(
  Operation.createCustomContract({
    address: new Address(issuer.publicKey()),
    wasmHash,
    salt: Keypair.random().rawPublicKey(),
    constructorArgs: [arg.address(token), arg.number(SEVEN_DAYS)],
  }),
);
console.log(`contract    ${contract}`);

const deployment: Deployment = {
  network: "testnet",
  networkPassphrase,
  rpcUrl,
  contract: String(contract),
  token,
  issuer: issuer.publicKey(),
  provider: provider.publicKey(),
};
const output = resolve(ROOT, process.argv[2] ?? ".data/deployment.json");
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify({ ...deployment, wasmHash: toHex(wasmHash) }, null, 2)}\n`);
console.log(`written to  ${output}`);

/** Our own build if there is one, otherwise the same code as the public contract. */
async function uploadedWasm(): Promise<Uint8Array> {
  if (!existsSync(WASM)) {
    const { executable } = await server.getContractInstance(TESTNET.contract);
    if (executable.type !== "contractExecutableWasm") throw new Error("the public contract has no wasm");
    return executable.wasmHash.toXdrObject();
  }
  const wasm = readFileSync(WASM);
  const uploaded = await server.getContractWasmByHash(sha256(wasm)).catch(() => null);
  if (!uploaded) await run(Operation.uploadContractWasm({ wasm }));
  return sha256(wasm);
}

async function run(operation: xdr.Operation): Promise<unknown> {
  const transaction = new TransactionBuilder(await server.getAccount(issuer.publicKey()), {
    fee: "100000",
    networkPassphrase,
  })
    .addOperation(operation)
    .setTimeout(120)
    .build();
  const ready = rpc.assembleTransaction(transaction, await simulate(server, transaction)).build();
  ready.sign(issuer);
  return (await submit(server, ready)).value;
}

async function exists(contractId: string): Promise<boolean> {
  return server.getContractInstance(contractId).then(
    () => true,
    () => false,
  );
}

async function fund(account: Keypair): Promise<void> {
  const known = await server.getAccount(account.publicKey()).catch(() => null);
  if (!known) await server.requestAirdrop(account.publicKey());
}

function key(name: string): Keypair {
  const existing = process.env[name] ?? savedKey(name);
  if (existing) return Keypair.fromSecret(existing);
  const made = Keypair.random();
  appendFileSync(KEYS_FILE, `${name}=${made.secret()}\n`, { mode: 0o600 });
  console.log(`new key     ${name}, saved in ${KEYS_FILE}`);
  return made;
}

function savedKey(name: string): string | undefined {
  if (!existsSync(KEYS_FILE)) return undefined;
  return new RegExp(`^${name}=(.+)$`, "m").exec(readFileSync(KEYS_FILE, "utf8"))?.[1];
}
