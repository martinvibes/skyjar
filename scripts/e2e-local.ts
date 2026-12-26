/**
 * End-to-end check against a running local stack:
 *   provider node (regtest, :8787) · demo wallet node (:8789) · Skyjar API (:8788)
 *
 * It exercises all three money paths with real transactions:
 *   1. Money out      — payer's USDC pays a demo-wallet Lightning invoice
 *   2. Payment link   — payer pays a held invoice, receiver claims locked USDC
 *   3. Lightning addr — demo wallet pays a Skyjar LNURL invoice, USDC delivered from deposit
 *
 * Run:  npx tsx scripts/e2e-local.ts
 */
import { Keypair } from "@stellar/stellar-sdk";
import { Skyjar, SkyjarError } from "../packages/sdk/src/index";

const API = process.env.SKYJAR_API_URL ?? "http://localhost:8788";
const WALLET = process.env.SKYJAR_WALLET_URL ?? "http://127.0.0.1:8789";

const skyjar = new Skyjar({ apiUrl: API });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(`${url} -> ${res.status} ${JSON.stringify(data)}`);
  return data as T;
}
async function get<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) throw new Error(`${url} -> ${res.status} ${JSON.stringify(data)}`);
  return data as T;
}

async function fund(kp: Keypair, usdc = "100"): Promise<void> {
  await skyjar.sandboxFund({ signer: kp, usdc });
}

async function balance(address: string): Promise<number> {
  const r = await get<{ usdc: string }>(`${API}/v1/wallet/${address}`);
  return Number(r.usdc);
}

async function waitFor<T>(label: string, fn: () => Promise<T | null | undefined | false>, timeoutMs = 90_000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${label}`);
    await sleep(1500);
  }
}

async function waitWalletPayment(hash: string): Promise<string> {
  return waitFor(`wallet payment ${hash.slice(0, 8)}`, async () => {
    const p = await get<{ status: string }>(`${WALLET}/payment/${hash}`);
    return p.status === "succeeded" ? "succeeded" : null;
  });
}

function ok(msg: string) {
  console.log(`  ✓ ${msg}`);
}

async function moneyOut(payer: Keypair) {
  console.log("\n1. Money out — USDC pays a Lightning invoice");
  const { invoice } = await post<{ invoice: string; payment_hash: string }>(`${WALLET}/invoice`, { msat: 500_000, memo: "coffee" });
  const before = await balance(payer.publicKey());
  const payment = await skyjar.pay(invoice, { signer: payer });
  if (payment.state !== "paid") throw new Error(`expected paid, got ${payment.state}: ${payment.error ?? ""}`);
  if (!payment.claimTxHash) throw new Error("no claim tx");
  await waitWalletPayment(payment.paymentHash);
  const after = await balance(payer.publicKey());
  ok(`paid ${payment.amount} USDC + ${payment.bond} bond; wallet received 500 sats`);
  ok(`payer balance ${before} → ${after} USDC`);
  ok(`lock tx ${payment.txHash?.slice(0, 12)}…  claim tx ${payment.claimTxHash.slice(0, 12)}…`);
}

async function paymentLink(payer: Keypair, receiver: Keypair) {
  console.log("\n2. Payment link — USDC payer escrows, receiver claims with secret");
  const before = await balance(receiver.publicKey());
  const link = await skyjar.createLink({ signer: receiver, amountUsdc: "1", memo: "dinner" });
  ok(`link ${link.url}`);
  const locked = await skyjar.escrowLink(link.id, { signer: payer });
  if (locked.state !== "locked") throw new Error(`expected locked, got ${locked.state}`);
  ok(`payer escrowed ${locked.amount} USDC (tx ${locked.lockTxHash?.slice(0, 12)}…)`);
  const claimed = await link.claim();
  if (claimed.state !== "claimed") throw new Error(`expected claimed, got ${claimed.state}`);
  await sleep(2000);
  const after = await balance(receiver.publicKey());
  ok(`receiver claimed with secret (tx ${claimed.claimTxHash?.slice(0, 12)}…); balance ${before} → ${after} USDC`);
  if (after - before < 0.99) throw new Error("receiver did not receive the escrowed USDC");
}

async function heldInvoiceLink(payer: Keypair, receiver: Keypair) {
  console.log("\n3. Payment link — Lightning payer pays a held invoice, provider locks USDC");
  const before = await balance(receiver.publicKey());
  const link = await skyjar.createLink({ signer: receiver, amountUsdc: "1", memo: "rent" });
  ok(`link ${link.url}`);
  const sent = await post<{ payment_hash: string }>(`${WALLET}/pay`, { invoice: link.invoice! });
  ok(`demo wallet paid the held invoice (hash ${sent.payment_hash.slice(0, 12)}…)`);
  const locked = await waitFor("provider to lock USDC", async () => {
    const r = await skyjar.getRequest(link.id);
    return r.state === "locked" ? r : null;
  });
  ok(`provider locked ${locked.amount} USDC on the contract (tx ${locked.lockTxHash?.slice(0, 12)}…)`);
  const claimed = await link.claim();
  if (claimed.state !== "claimed") throw new Error(`expected claimed, got ${claimed.state}`);
  await waitWalletPayment(sent.payment_hash);
  await sleep(2000);
  const after = await balance(receiver.publicKey());
  ok(`receiver claimed (tx ${claimed.claimTxHash?.slice(0, 12)}…); provider claimed the Lightning payment; balance ${before} → ${after} USDC`);
  if (after - before < 0.99) throw new Error("receiver did not receive the locked USDC");
}

async function lightningAddress(receiver: Keypair) {
  console.log("\n4. Lightning address — demo wallet pays a Skyjar LNURL invoice");
  const before = await balance(receiver.publicKey());
  const meta = await get<{ callback: string; tag: string }>(`${API}/.well-known/lnurlp/${receiver.publicKey()}`);
  if (meta.tag !== "payRequest") throw new Error("bad LNURL response");
  const msat = 2_000_000; // 2000 sats = 2 USDC at the demo rate
  const cb = await get<{ pr?: string; reason?: string }>(`${meta.callback}?amount=${msat}`);
  if (!cb.pr) throw new Error(`LNURL callback: ${cb.reason}`);
  const sent = await post<{ payment_hash: string }>(`${WALLET}/pay`, { invoice: cb.pr });
  await waitWalletPayment(sent.payment_hash);
  ok(`wallet paid ${msat / 1000} sats (hash ${sent.payment_hash.slice(0, 12)}…)`);
  const delivery = await waitFor("delivery on contract", async () => {
    const d = await get<{ delivery: unknown }>(`${API}/v1/verify/delivery/${sent.payment_hash}`);
    return d.delivery ? d.delivery : null;
  });
  ok(`contract recorded delivery ${JSON.stringify(delivery, (_k, v) => (typeof v === "bigint" ? v.toString() : v))}`);
  const after = await balance(receiver.publicKey());
  ok(`receiver balance ${before} → ${after} USDC`);
  if (after - before < 1.99) throw new Error("receiver did not receive the instant payment");
}

async function main() {
  const cfg = await skyjar.config();
  console.log(`Skyjar API ${API} · contract ${cfg.contractId}`);
  const payer = Keypair.random();
  const receiver = Keypair.random();
  await fund(payer, "100");
  await fund(receiver, "1");
  console.log(`payer ${payer.publicKey()} funded with 100 test USDC`);
  console.log(`receiver ${receiver.publicKey()} funded with 1 test USDC`);
  try {
    await moneyOut(payer);
    await paymentLink(payer, receiver);
    await heldInvoiceLink(payer, receiver);
    await lightningAddress(receiver);
  } catch (err) {
    if (err instanceof SkyjarError) console.error(`SkyjarError ${err.status}: ${err.message}`);
    throw err;
  }
  console.log("\nAll money paths work end to end.");
}

main().catch((err) => {
  console.error("\nE2E FAILED:", err.message ?? err);
  process.exit(1);
});
