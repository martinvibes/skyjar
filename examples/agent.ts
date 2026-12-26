/**
 * An agent that holds only USDC on Stellar, paying for an API that prices in
 * sats and answers 402 Payment Required with a BOLT11 invoice (the x402
 * pattern, which now speaks Lightning).
 *
 * The agent never touches a Lightning wallet, a channel, or BTC. It hands its
 * Stellar keypair to `skyjar.lightningWallet(...)` and pays the 402 invoice
 * like any other Lightning client would — with a hard per-payment cap.
 *
 *   npx tsx examples/agent.ts
 *
 * By default the "API" is a stub that issues real regtest invoices from the
 * local demo wallet node (./scripts/demo.sh keeps it at :8789). Point
 * SKYJAR_API_URL at a deployment and SKYJAR_INVOICE at a real invoice to pay
 * something real on testnet.
 */
import { Keypair } from "@stellar/stellar-sdk";
import { Skyjar } from "../packages/sdk/src/index";

const skyjar = new Skyjar({ apiUrl: process.env.SKYJAR_API_URL ?? "http://localhost:8788" });
const WALLET = process.env.SKYJAR_WALLET_URL ?? "http://127.0.0.1:8789";

/** A paid endpoint. 402 body: { price_sats, invoice }. */
async function callPricedApi(query: string): Promise<{ ok: boolean; status: number; invoice?: string; body?: unknown }> {
  if (process.env.SKYJAR_INVOICE) {
    return { ok: false, status: 402, invoice: process.env.SKYJAR_INVOICE };
  }
  const msat = 500_000; // 500 sats per call
  const res = await fetch(`${WALLET}/invoice`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ msat, memo: `agent:${query}` }),
  });
  const { invoice } = (await res.json()) as { invoice: string };
  return { ok: false, status: 402, invoice };
}

async function main() {
  // A throwaway agent wallet on testnet with 100 test USDC and nothing else.
  const agent = Keypair.random();
  await skyjar.sandboxFund({ signer: agent, usdc: "100" });
  const wallet = skyjar.lightningWallet({ signer: agent, maxUsdcPerPayment: "1" });
  console.log(`agent ${agent.publicKey()}\n  lightning address: ${await wallet.address()}\n`);

  for (const query of ["weather:lagos", "weather:abuja"]) {
    const challenge = await callPricedApi(query);
    if (challenge.status !== 402 || !challenge.invoice) {
      console.log(`${query} -> ${challenge.status}`);
      continue;
    }
    // 402 Payment Required: pay the invoice from USDC, capped at 1 USDC.
    const receipt = await wallet.payInvoice(challenge.invoice);
    console.log(`${query} -> paid ${receipt.amount} USDC (+${receipt.bond} bond), state ${receipt.state}, claim ${receipt.claimTxHash?.slice(0, 10)}…`);
  }
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
