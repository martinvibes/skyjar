import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { TESTNET, type Call } from "@skyjar/sdk";
import { Provider } from "../src/money/provider";
import { BEN } from "./helpers";

const USDC = 10_000_000n;
const NODE = "03".repeat(33);

let record: { nodeId: string; deposit: bigint; leaveAfter: number };
let balance: bigint;
let did: string[];
let provider: Provider;

beforeEach(() => {
  record = { nodeId: NODE, deposit: 2_000n * USDC, leaveAfter: 0 };
  balance = 5_000n * USDC;
  did = [];
  const chain = {
    address: BEN,
    deployment: TESTNET,
    contract: { provider: async () => ({ ...record }), balance: async () => balance },
    send: async (call: Call) => {
      did.push(call.method);
      record.deposit = 2_000n * USDC;
      return { hash: "tx" };
    },
  };
  const dollars = {
    buy: async (address: string, amount: bigint) => {
      did.push("buy");
      assert.equal(address, BEN);
      balance += amount;
    },
  };
  const node = { status: async () => ({ node_id: NODE, channels: [] }) };
  const config = { deposit: 2_000n * USDC, maxPayment: 500n * USDC };
  provider = new Provider(chain as never, {} as never, dollars as never, node as never, config);
});

test("fills its deposit up again after it paid someone", async () => {
  record.deposit = 100n * USDC;
  await provider.tend();
  assert.deepEqual(did, ["top_up"]);
  assert.equal(provider.mostToDeliver(), 500n * USDC, "and can promise as much as before");
  await provider.tend();
  assert.deepEqual(did, ["top_up"], "once is enough");
});

test("buys test USDC before it runs out", async () => {
  balance = 10n * USDC;
  await provider.tend();
  assert.deepEqual(did, ["buy"]);
  assert.equal(balance, 7_000n * USDC, "a whole deposit, and ten of the largest payments");
  await provider.tend();
  assert.deepEqual(did, ["buy"], "once is enough");
});

test("a provider that is leaving does not put more in", async () => {
  record = { ...record, deposit: 100n * USDC, leaveAfter: 1_800_000_000 };
  await provider.tend();
  assert.deepEqual(did, []);
});
