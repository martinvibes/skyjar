/**
 * Payday. One wallet with USDC pays a list of people, each where they like to
 * be paid: a Lightning address, a Skyjar name or a Stellar address.
 *
 *   npx tsx examples/payroll.ts shop=2.50 ada@wallet.example=40
 *
 * It pays from SKYJAR_SECRET, or from a new test wallet, through the public
 * Skyjar. SKYJAR_API_URL names another one.
 */
import { Keypair } from "@stellar/stellar-sdk";
import { keypairSigner, Skyjar, TESTNET } from "@skyjar/sdk";

const { SKYJAR_SECRET: secret, SKYJAR_API_URL: apiUrl = "https://api-production-fad32692.up.railway.app" } = process.env;
const people = process.argv.slice(2).map((entry) => entry.split("=") as [to: string, usdc: string]);
if (!people.length || people.some(({ length }) => length !== 2)) {
  console.error("Say who gets how much: npx tsx examples/payroll.ts shop=2.50 ada@wallet.example=40");
  process.exit(1);
}

const signer = keypairSigner(secret ? Keypair.fromSecret(secret) : Keypair.random(), TESTNET.networkPassphrase);
const skyjar = new Skyjar({ apiUrl, signer });
await skyjar.openWallet();
if (!secret) await skyjar.sandbox.usdc();

let unpaid = 0;
for (const [to, usdc] of people) {
  // One after another: someone who cannot be paid does not hold up the rest.
  try {
    const most = String(Number(usdc) * 1.02);
    const { state, amount, problem, endTx, lockTx } = await skyjar.pay({ to, usdc, note: "Payday" }, { most });
    if (state !== "settled") throw new Error(problem ?? "it came back");
    console.log(`✓ ${to} got ${usdc} USDC for ${amount} (${endTx ?? lockTx})`);
  } catch (error) {
    unpaid++;
    console.log(`✗ ${to}: ${error instanceof Error ? error.message : error}`);
  }
}
process.exit(unpaid ? 1 : 0);
