/**
 * Stellar / Soroban helpers for the Skyjar contract.
 *
 * Two kinds of calls:
 *  - read-only views through simulation (parse_invoice, get_payment, ...)
 *  - provider-signed state changes (lock, deliver, claim, cancel_payment, ...)
 *  - `buildPayTx`: an unsigned transaction for the payer, with the provider
 *    already signed as the fee source and co-signer.
 */
import {
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { config } from "./config";

export const server = new rpc.Server(config.rpcUrl, { allowHttp: config.rpcUrl.startsWith("http://") });

export function providerKeypair(): Keypair {
  if (!config.provider.stellarSecret) {
    throw new Error("SKYJAR_PROVIDER_SECRET is not set");
  }
  return Keypair.fromSecret(config.provider.stellarSecret);
}

export function providerAddress(): string {
  return providerKeypair().publicKey();
}

const contract = () => new Contract(config.contractId);

// ---- ScVal builders -------------------------------------------------------

export const sc = {
  addr: (a: string) => new Address(a).toScVal(),
  u64: (v: number | bigint) => nativeToScVal(BigInt(v), { type: "u64" }),
  i128: (v: number | bigint | string) => nativeToScVal(BigInt(v), { type: "i128" }),
  bytes: (b: Uint8Array | Buffer) => nativeToScVal(b, { type: "bytes" }),
  hash32: (hex: string) => nativeToScVal(Buffer.from(hex.replace(/^0x/, ""), "hex"), { type: "bytes" }),
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- Reads ----------------------------------------------------------------

/** Simulate a read-only call on any contract as the provider account. */
export async function viewOn<T = unknown>(contractId: string, method: string, args: xdr.ScVal[] = []): Promise<T> {
  const account = await server.getAccount(providerAddress());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`view ${method}: ${sim.error}`);
  const retval = sim.result?.retval;
  return (retval ? scValToNative(retval) : null) as T;
}

/** Simulate a read-only Skyjar contract call. */
export function view<T = unknown>(method: string, args: xdr.ScVal[] = []): Promise<T> {
  return viewOn<T>(config.contractId, method, args);
}

/** USDC balance (stroops) of any Stellar address. */
export async function usdcBalance(address: string): Promise<bigint> {
  const v = await viewOn<bigint>(config.tokenId, "balance", [sc.addr(address)]);
  return BigInt(v ?? 0);
}

// ---- Provider-signed writes ------------------------------------------------

async function waitForTx(hash: string, timeoutMs = 40_000): Promise<{ txHash: string; value: unknown }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await server.getTransaction(hash);
    if (res.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return { txHash: hash, value: res.returnValue ? scValToNative(res.returnValue) : null };
    }
    if (res.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`transaction ${hash} failed`);
    }
    await sleep(1200);
  }
  throw new Error(`transaction ${hash} timed out`);
}

/** Invoke a Skyjar contract method signed by the provider account. */
export function invokeAsProvider(method: string, args: xdr.ScVal[]): Promise<{ txHash: string; value: unknown }> {
  return invokeAs(providerKeypair().secret(), method, args);
}

/** Invoke a Skyjar contract method signed by any secret key. Server-side only. */
export async function invokeAs(secret: string, method: string, args: xdr.ScVal[]): Promise<{ txHash: string; value: unknown }> {
  const kp = Keypair.fromSecret(secret);
  const account = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
    .addOperation(contract().call(method, ...args))
    .setTimeout(60)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`invoke ${method}: ${sim.error}`);
  const prepared = rpc.assembleTransaction(tx, sim).build();
  prepared.sign(kp);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") throw new Error(`send ${method} failed: ${JSON.stringify(sent.errorResult)}`);
  return waitForTx(sent.hash);
}

/**
 * Sandbox faucet: mint test USDC to an address, signed by the test issuer.
 * The recipient must already hold a USDC trustline (the wallet adds it — see
 * `sandboxFund` in the SDK — because the issuer cannot add one for someone else).
 */
export async function mintTestUsdc(address: string, stroops: bigint): Promise<{ txHash: string }> {
  if (!config.issuerSecret) throw new Error("SKYJAR_ISSUER_SECRET is not set (faucet disabled)");
  const kp = Keypair.fromSecret(config.issuerSecret);
  const account = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
    .addOperation(new Contract(config.tokenId).call("mint", sc.addr(address), sc.i128(stroops)))
    .setTimeout(60)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`faucet: ${sim.error}`);
  const prepared = rpc.assembleTransaction(tx, sim).build();
  prepared.sign(kp);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") throw new Error(`faucet send failed: ${JSON.stringify(sent.errorResult)}`);
  return waitForTx(sent.hash);
}

// ---- Payer-built transaction ------------------------------------------------

export interface PayTxInput {
  payer: string;
  amount: bigint;
  bond: bigint;
  invoice: string;
  deadline: number;
}

/**
 * Build the `pay` transaction for a payer. The provider is the source account
 * (it pays the network fee) but does NOT sign here: the payer has to modify
 * the auth entries before anyone signs the envelope, so the provider's
 * signature is added in `submitSignedXdr` over the final bytes.
 */
export async function buildPayTx(input: PayTxInput): Promise<{ xdr: string; paymentHash: string }> {
  const kp = providerKeypair();
  const account = await server.getAccount(kp.publicKey());
  const invoiceBytes = Buffer.from(input.invoice, "utf8");
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
    .addOperation(
      contract().call(
        "pay",
        sc.addr(input.payer),
        sc.addr(kp.publicKey()),
        sc.i128(input.amount),
        sc.i128(input.bond),
        sc.bytes(invoiceBytes),
        sc.u64(input.deadline),
      ),
    )
    .setTimeout(120)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`simulate pay: ${sim.error}`);
  const prepared = rpc.assembleTransaction(tx, sim).build();
  const parsed = await view<{ payment_hash: Buffer }>("parse_invoice", [sc.bytes(invoiceBytes)]);
  return { xdr: prepared.toXDR(), paymentHash: Buffer.from(parsed.payment_hash).toString("hex") };
}

export interface EscrowTxInput {
  payer: string;
  receiver: string;
  amount: bigint;
  hashHex: string;
  deadline: number;
}

/**
 * Build the `escrow` transaction for a payer paying a payment link with USDC.
 * Like `pay`, the provider is the fee source and the payer signs only the
 * authorization entry; the provider co-signs the envelope at submit.
 */
export async function buildEscrowTx(input: EscrowTxInput): Promise<{ xdr: string }> {
  const kp = providerKeypair();
  const account = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
    .addOperation(
      contract().call(
        "escrow",
        sc.addr(input.payer),
        sc.addr(input.receiver),
        sc.i128(input.amount),
        sc.hash32(input.hashHex),
        sc.u64(input.deadline),
      ),
    )
    .setTimeout(120)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`simulate escrow: ${sim.error}`);
  return { xdr: rpc.assembleTransaction(tx, sim).build().toXDR() };
}

/**
 * Submit a payer-signed transaction. The provider co-signs the envelope here,
 * after the payer's authorization entries are final.
 */
export async function submitSignedXdr(signedXdr: string): Promise<{ txHash: string; value: unknown }> {
  const tx = TransactionBuilder.fromXDR(signedXdr, config.networkPassphrase);
  tx.sign(providerKeypair());
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`submit failed: ${JSON.stringify(sent.errorResult)}`);
  return waitForTx(sent.hash);
}

// ---- Typed contract wrappers ------------------------------------------------

export interface InvoiceInfo {
  payment_hash: Buffer;
  msat: bigint;
  node_pubkey: Buffer;
  timestamp: bigint;
  expiry: bigint;
  has_description_hash: boolean;
  description_hash: Buffer;
}

export async function parseInvoice(invoice: string): Promise<InvoiceInfo> {
  const info = await view<InvoiceInfo>("parse_invoice", [sc.bytes(Buffer.from(invoice, "utf8"))]);
  return {
    ...info,
    msat: BigInt(info.msat),
    timestamp: BigInt(info.timestamp),
    expiry: BigInt(info.expiry),
  };
}

export async function getPayment(hashHex: string) {
  return view<null | { payer: string; provider: string; amount: bigint; bond: bigint; msat: bigint; deadline: bigint; state: number }>(
    "get_payment",
    [sc.hash32(hashHex)],
  );
}

export async function getLock(hashHex: string) {
  return view<null | { provider: string; receiver: string; amount: bigint; deadline: bigint; state: number }>("get_lock", [
    sc.hash32(hashHex),
  ]);
}

export async function getDelivery(hashHex: string) {
  return view<null | { provider: string; receiver: string; amount: bigint }>("get_delivery", [sc.hash32(hashHex)]);
}

export async function getProvider(addr: string) {
  return view<null | { node_pubkey: Buffer; deposit: bigint; leave_after: bigint }>("get_provider", [sc.addr(addr)]);
}

export async function getOrder(orderId: number) {
  return view<null | { payer: string; seller: string; amount: bigint; bond: bigint; deadline: bigint; state: number }>(
    "get_order",
    [sc.u64(orderId)],
  );
}

export const contractWrites = {
  lock: (receiver: string, amount: bigint, hashHex: string, deadline: number) =>
    invokeAsProvider("lock", [sc.addr(providerAddress()), sc.addr(receiver), sc.i128(amount), sc.hash32(hashHex), sc.u64(deadline)]),
  deliver: (hashHex: string, receiver: string, amount: bigint) =>
    invokeAsProvider("deliver", [sc.addr(providerAddress()), sc.hash32(hashHex), sc.addr(receiver), sc.i128(amount)]),
  claim: (preimageHex: string) => invokeAsProvider("claim", [sc.hash32(preimageHex)]),
  cancelPayment: (hashHex: string) => invokeAsProvider("cancel_payment", [sc.hash32(hashHex)]),
  settleOrder: (orderId: number) => invokeAsProvider("settle_order", [sc.u64(orderId)]),
  cancelOrder: (orderId: number) => invokeAsProvider("cancel_order", [sc.u64(orderId)]),
};
