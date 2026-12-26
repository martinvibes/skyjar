/**
 * Catch the cheat.
 *
 * A receiver hands out a Lightning address. The provider collects the
 * Lightning payment… and never delivers the USDC. Because the invoice's
 * description hash commits to the terms (skyjar:v1:<receiver>:<rate>), anyone
 * holding the receipt — the invoice plus the preimage Lightning revealed when
 * the provider claimed it — can call claim_unpaid() on the contract and take
 * what the receiver is owed PLUS a 10% bonus out of the provider's deposit.
 *
 * Run against the local stack:  npx tsx scripts/demo-cheat.ts
 */
import { createHash } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { Skyjar } from "../packages/sdk/src/index";

const API = process.env.SKYJAR_API_URL ?? "http://localhost:8788";
const WALLET = process.env.SKYJAR_WALLET_URL ?? "http://127.0.0.1:8789";
const PROVIDER = process.env.SKYJAR_PROVIDER_URL ?? "http://127.0.0.1:8787";
const MSAT_PER_USDC = Number(process.env.SKYJAR_MSAT_PER_USDC ?? 1_000_000);

const skyjar = new Skyjar({ apiUrl: API });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sha256 = (s: string) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(`${url} -> ${res.status} ${JSON.stringify(data)}`);
  return data as T;
}
async function get<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return (await res.json()) as T;
}
const balance = async (a: string) => Number((await get<{ usdc: string }>(`${API}/v1/wallet/${a}`)).usdc);

async function main() {
  const receiver = Keypair.random();
  await skyjar.sandboxFund({ signer: receiver, usdc: "1" });
  const before = await balance(receiver.publicKey());
  const providerBefore = (await get<{ deposit: string }>(`${API}/v1/provider`)).deposit;
  console.log(`receiver ${receiver.publicKey()} · balance ${before} USDC`);
  console.log(`provider deposit ${providerBefore} USDC\n`);

  // 1. The receiver's Lightning address invoice: 1000 sats = 1 USDC.
  const msat = 1_000_000;
  const terms = `skyjar:v1:${receiver.publicKey()}:${MSAT_PER_USDC}`;
  const { invoice, payment_hash } = await post<{ invoice: string; payment_hash: string }>(`${PROVIDER}/instant-invoice`, {
    msat,
    description_hash: sha256(terms),
    expiry_secs: 3600,
  });
  console.log(`1. invoice issued with terms committed in its description hash: ${terms}`);

  // 2. A payer pays it. The provider claims the payment (so the preimage
  //    becomes public) but — this is the cheat — never calls deliver().
  await post(`${WALLET}/pay`, { invoice });
  let preimage = "";
  for (let i = 0; i < 40 && !preimage; i++) {
    await sleep(1500);
    const p = await get<{ status: string; preimage?: string }>(`${WALLET}/payment/${payment_hash}`);
    if (p.status === "succeeded" && p.preimage) preimage = p.preimage;
  }
  if (!preimage) throw new Error("wallet payment did not settle");
  console.log(`2. provider collected the payment and revealed the preimage ${preimage.slice(0, 16)}… (but delivered nothing)`);

  const owed = (BigInt(msat) * 10_000_000n) / BigInt(MSAT_PER_USDC);
  console.log(`   receiver is owed ${Number(owed) / 1e7} USDC + 10% bonus`);

  // 3. Anyone with the receipt calls claim_unpaid. The contract pays the
  //    receiver from the provider's deposit.
  const res = await skyjar.claimUnpaid({ invoice, preimage, terms, receiver: receiver.publicKey() });
  await sleep(2000);
  const after = await balance(receiver.publicKey());
  const providerAfter = (await get<{ deposit: string }>(`${API}/v1/provider`)).deposit;
  console.log(`3. claim_unpaid tx ${res.txHash.slice(0, 16)}…`);
  console.log(`   receiver balance ${before} → ${after} USDC (+${(after - before).toFixed(2)})`);
  console.log(`   provider deposit ${providerBefore} → ${providerAfter} USDC`);
  if (after - before < 1.09) throw new Error("receiver did not receive owed + bonus");
  console.log("\nThe cheat cost the provider its deposit. The receiver got paid anyway.");
}

main().catch((err) => {
  console.error("\nDEMO FAILED:", err.message ?? err);
  process.exit(1);
});
