/**
 * Payroll, the thin way: one Stellar USDC account pays a list of people who
 * only have Lightning addresses (or BOLT11 invoices). No batch contract, no
 * custody — just the SDK in a loop.
 *
 *   npx tsx examples/payroll.ts alice@wallet.example:5 bob@wallet.example:2.5 lnbc50n...
 *
 * Entries are `<lightning-address>:<usdc>` or a bare invoice (amount in the
 * invoice). With SKYJAR_SECRET set it pays from that Stellar account;
 * otherwise it generates a throwaway testnet account and sandbox-funds it.
 */
import { Keypair } from "@stellar/stellar-sdk";
import { Skyjar } from "../packages/sdk/src/index";

const skyjar = new Skyjar({ apiUrl: process.env.SKYJAR_API_URL ?? "http://localhost:8788" });

async function main() {
  const entries = process.argv.slice(2);
  if (entries.length === 0) {
    console.error("usage: tsx examples/payroll.ts <lightning-address>:<usdc> | <bolt11> ...");
    process.exit(1);
  }

  let signer: Keypair;
  if (process.env.SKYJAR_SECRET) {
    signer = Keypair.fromSecret(process.env.SKYJAR_SECRET);
  } else {
    signer = Keypair.random();
    console.log(`no SKYJAR_SECRET — using throwaway ${signer.publicKey()} (testnet sandbox)`);
    await skyjar.sandboxFund({ signer, usdc: "500" });
  }

  let paid = 0;
  let failed = 0;
  for (const entry of entries) {
    const [target, amountUsdc] = entry.includes(":") && !entry.startsWith("ln") ? entry.split(":") : [entry, undefined];
    try {
      const p = await skyjar.pay(target, { signer, amountUsdc });
      if (p.state === "paid") {
        paid++;
        console.log(`✓ ${target}  ${p.amount} USDC + ${p.bond} bond  (${p.claimTxHash?.slice(0, 10) ?? p.txHash?.slice(0, 10)}…)`);
      } else {
        failed++;
        console.log(`✗ ${target}  ${p.state} — ${p.error ?? "not delivered"}`);
      }
    } catch (err) {
      failed++;
      console.log(`✗ ${target}  ${(err as Error).message}`);
    }
  }
  console.log(`\n${paid} paid, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
