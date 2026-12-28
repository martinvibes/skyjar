/**
 * Put a Skyjar contract of your own on Stellar testnet. Like the public one, it
 * holds Circle's test USDC.
 *
 *   npm run deploy:contract -- [output file, default .data/deployment.json]
 *
 * Needs no keys: if the provider has none yet, this makes one and saves it in
 * `.env.local`, which git ignores, or in the file named by SKYJAR_KEYS_FILE.
 * Nothing here can change a contract after it is created, because the contract
 * has no admin.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Address, Keypair, Operation, rpc, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { arg, openAccount, sha256, simulate, stellarServer, submit, TESTNET, toHex } from "@skyjar/sdk";

const ROOT = resolve(import.meta.dirname, "..");
const WASM = resolve(ROOT, "contracts/target/wasm32v1-none/release/skyjar.wasm");
const KEYS_FILE = resolve(ROOT, process.env.SKYJAR_KEYS_FILE ?? ".env.local");
const PROVIDER_KEY = "SKYJAR_PROVIDER_SECRET";
const SEVEN_DAYS = 7 * 24 * 60 * 60;

const server = stellarServer(TESTNET.rpcUrl);
const provider = providerKey();
const known = await server.getAccount(provider.publicKey()).catch(() => null);
if (!known) await openAccount(server, provider.publicKey());

const wasmHash = await uploadedWasm();
const contract = await run(
  Operation.createCustomContract({
    address: new Address(provider.publicKey()),
    wasmHash,
    salt: Keypair.random().rawPublicKey(),
    constructorArgs: [arg.address(TESTNET.token), arg.number(SEVEN_DAYS)],
  }),
);
console.log(`contract    ${contract}`);

const deployment = { ...TESTNET, contract: String(contract), provider: provider.publicKey(), wasmHash: toHex(wasmHash) };
const output = resolve(ROOT, process.argv[2] ?? ".data/deployment.json");
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify(deployment, null, 2)}\n`);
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
  const transaction = new TransactionBuilder(await server.getAccount(provider.publicKey()), {
    fee: "100000",
    networkPassphrase: TESTNET.networkPassphrase,
  })
    .addOperation(operation)
    .setTimeout(120)
    .build();
  const ready = rpc.assembleTransaction(transaction, await simulate(server, transaction)).build();
  ready.sign(provider);
  return (await submit(server, ready)).value;
}

function providerKey(): Keypair {
  const existing = process.env[PROVIDER_KEY] ?? savedKey();
  if (existing) return Keypair.fromSecret(existing);
  const made = Keypair.random();
  appendFileSync(KEYS_FILE, `${PROVIDER_KEY}=${made.secret()}\n`, { mode: 0o600 });
  console.log(`new key     ${PROVIDER_KEY}, saved in ${KEYS_FILE}`);
  return made;
}

function savedKey(): string | undefined {
  if (!existsSync(KEYS_FILE)) return undefined;
  return new RegExp(`^${PROVIDER_KEY}=(.+)$`, "m").exec(readFileSync(KEYS_FILE, "utf8"))?.[1];
}
