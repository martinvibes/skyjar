import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Asset, Keypair, Operation, type xdr } from "@stellar/stellar-sdk";
import { StellarError, TESTNET } from "@skyjar/sdk";
import { TestDollars } from "../src/sandbox/dollars";
import { ADA } from "./helpers";

const XLM = 10_000_000n;
const provider = Keypair.random();

let xlm: bigint | null;
let asked: string[];
let sent: { operation: Operation; signers: string[] }[];
let trouble: Error | null;
let dollars: TestDollars;

beforeEach(() => {
  xlm = 25_000n * XLM;
  asked = [];
  sent = [];
  trouble = null;
  const server = {
    getAccountEntry: async (address: string) => {
      if (xlm === null) throw new Error(`Account not found: ${address}`);
      return { balance: xlm };
    },
    fundAddress: async (address: string) => asked.push(address),
  };
  const sendOperations = async (operations: xdr.Operation[], signers: Keypair[]) => {
    if (trouble) throw trouble;
    for (const one of operations) {
      sent.push({ operation: Operation.fromXdrObject(one) as never, signers: signers.map((key) => key.publicKey()) });
    }
    return { hash: "tx" };
  };
  const draft = async (_source: Keypair, operations: xdr.Operation[]) => operations;
  const chain = { address: provider.publicKey(), deployment: TESTNET, provider, server, sendOperations, draft, launch: sendOperations };
  dollars = new TestDollars(chain as never);
});

test("the USDC is Circle's", () => {
  // From developers.circle.com/stablecoins/usdc-contract-addresses, under Stellar Testnet.
  assert.equal(TESTNET.issuer, "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
  assert.equal(new Asset("USDC", TESTNET.issuer).contractId(TESTNET.networkPassphrase), TESTNET.token);
});

test("buys USDC with test XLM and sends it straight to whoever it is for", async () => {
  assert.equal(await dollars.buy(ADA, 100n * XLM), "tx");
  const [{ operation, signers }] = sent as [(typeof sent)[0]];
  const { type, source, sendAsset, sendMax, destination, destAsset, destAmount } = operation as unknown as Record<string, unknown>;
  assert.equal(type, "pathPaymentStrictReceive");
  assert.deepEqual([source, String(sendAsset), sendMax], [provider.publicKey(), "native", "500.0000000"]);
  assert.deepEqual([destination, String(destAsset), destAmount], [ADA, `USDC:${TESTNET.issuer}`, "100.0000000"]);
  assert.deepEqual(signers, [provider.publicKey()]);
});

test("says where else there is USDC when none can be bought", async () => {
  trouble = new StellarError("The transaction failed on Stellar. Nothing was moved.");
  await assert.rejects(dollars.buy(ADA, XLM), /faucet\.circle\.com/);
  trouble = new Error("Stellar could not answer");
  await assert.rejects(dollars.buy(ADA, XLM), /could not answer/, "but not when it may have been bought");
});

test("asks the faucet for more test XLM only when it runs low", async () => {
  await dollars.tend();
  xlm = null;
  await dollars.tend();
  assert.deepEqual(asked, [], "enough, or no account to put it in yet");

  xlm = 5_000n * XLM;
  await dollars.tend();
  const [{ operation, signers }] = sent as [(typeof sent)[0]];
  const { type, destination } = operation as unknown as Record<string, unknown>;
  assert.deepEqual([type, destination], ["accountMerge", provider.publicKey()]);
  assert.deepEqual(signers, asked, "a new account asked, and handed everything over");
});
