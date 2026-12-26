/**
 * Register the provider operator on the Skyjar contract.
 *
 *   SKYJAR_PROVIDER_SECRET=...            Stellar secret of the provider account (already holds USDC)
 *   SKYJAR_PROVIDER_NODE_PUBKEY=02ab...   compressed hex pubkey of the provider's Lightning node (GET /node on the provider)
 *   SKYJAR_DEPOSIT_USDC=50                deposit to lock (default 50)
 *
 * Run from the repo root:  npx tsx scripts/register-provider.ts
 * Idempotent: does nothing if the provider is already registered.
 */
import { Keypair } from "@stellar/stellar-sdk";
import { getProvider, invokeAs, sc } from "../services/api/src/stellar";
import { usdcToStroops } from "../services/api/src/quotes";

async function main() {
  const secret = process.env.SKYJAR_PROVIDER_SECRET;
  const nodePubkey = process.env.SKYJAR_PROVIDER_NODE_PUBKEY;
  if (!secret) throw new Error("SKYJAR_PROVIDER_SECRET is not set");
  if (!nodePubkey || !/^0[23][0-9a-fA-F]{64}$/.test(nodePubkey)) {
    throw new Error("SKYJAR_PROVIDER_NODE_PUBKEY must be a 33-byte compressed hex pubkey (02… or 03…)");
  }
  const kp = Keypair.fromSecret(secret);
  const address = kp.publicKey();
  const existing = await getProvider(address);
  if (existing) {
    console.log(`provider ${address} already registered (deposit ${existing.deposit})`);
    return;
  }
  const deposit = usdcToStroops(process.env.SKYJAR_DEPOSIT_USDC ?? "50");
  const res = await invokeAs(secret, "join", [sc.addr(address), sc.bytes(Buffer.from(nodePubkey, "hex")), sc.i128(deposit)]);
  console.log(`provider ${address} registered with deposit ${deposit} stroops (tx ${res.txHash})`);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
