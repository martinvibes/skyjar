/**
 * A program with its own wallet buys something from a web service.
 *
 * The service only takes Bitcoin over Lightning: it answers "402 Payment
 * Required" with an invoice (L402). The program only has USDC on Stellar.
 * Skyjar pays the invoice, and its receipt opens the service.
 *
 *   npx tsx examples/agent.ts                            against the public Skyjar
 *   npx tsx examples/agent.ts http://localhost:3000      against your own
 */
import { Keypair } from "@stellar/stellar-sdk";
import { AgentWallet, keypairSigner, Skyjar, TESTNET } from "@skyjar/sdk";

const apiUrl = process.argv[2] ?? "https://api-production-fad32692.up.railway.app";
const signer = keypairSigner(Keypair.random(), TESTNET.networkPassphrase);
const skyjar = new Skyjar({ apiUrl, signer });
await skyjar.openWallet();
await skyjar.sandbox.usdc();
console.log(`The program's wallet is ${skyjar.address}. It has 100 test USDC and no bitcoin.`);

const agent = new AgentWallet(skyjar, { each: "0.05", daily: "0.10" });
const service = `${apiUrl}/v1/sandbox/price`;
console.log(`Asking ${service}`);
console.log(`  without paying: ${(await fetch(service)).status}`);
console.log(`  with its wallet: ${JSON.stringify(await (await agent.fetch(service)).json())}`);
console.log(`  again, on the same receipt: ${(await agent.fetch(service)).status}`);
console.log(`It may still spend ${agent.left} USDC today.`);

const greedy = await skyjar.sandbox.invoice(5_000, "Far too expensive");
await agent.pay({ to: greedy }).catch((error: Error) => console.log(`A bill for 5,000 sats: ${error.message}`));
