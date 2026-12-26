import assert from "node:assert/strict";
import { test } from "node:test";
import { fromHex, newSecret, sha256, toHex } from "@skyjar/sdk";
import { PaidPrice } from "../src/sandbox/paid-price";
import type { TestWallet } from "../src/sandbox/test-wallet";
import { Seal } from "../src/seal";

const receipt = newSecret();
const hash = toHex(sha256(fromHex(receipt)));
const wallet = { bill: async () => ({ invoice: "lnbcrt210n1", payment_hash: hash }) } as unknown as TestWallet;
const price = new PaidPrice(wallet, new Seal(Buffer.alloc(32, 7), "paid price"));

test("a pass works with the receipt of its own invoice, for an hour", async (t) => {
  const challenge = await price.bill();
  const [, pass] = /^L402 macaroon="([\w+/=]+)", invoice="lnbcrt210n1"$/.exec(challenge)!;
  assert.ok(price.accepts(`L402 ${pass}:${receipt}`));
  assert.ok(price.accepts(`LSAT ${pass}:${receipt}`), "the protocol's old name");

  const [, until, mark] = Buffer.from(pass!, "base64").toString().split(".");
  const other = newSecret();
  const forged = (facts: string) => `L402 ${Buffer.from(facts).toString("base64")}:${other}`;
  assert.ok(!price.accepts(`L402 ${pass}:${other}`), "a receipt for something else");
  assert.ok(!price.accepts(forged(`${toHex(sha256(fromHex(other)))}.${until}.${mark}`)), "a pass for another invoice");
  for (const nonsense of ["", "Bearer abc", `L402 ${pass}`, `L402 :${receipt}`]) assert.ok(!price.accepts(nonsense), nonsense);

  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 61 * 60_000 });
  assert.ok(!price.accepts(`L402 ${pass}:${receipt}`), "an old pass");
});
