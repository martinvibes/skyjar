import assert from "node:assert/strict";
import { test } from "node:test";
import { readPhone } from "../src/flows/airtime";
import { readRecipient, readUsdc } from "../src/flows/recipients";
import { decodeLnurl } from "../src/lightning/lnurl";
import { agree } from "../src/money/rates";
import { BEN } from "./helpers";

const read = (text: string) => readRecipient(text, "skyjar.example");

test("knows what someone typed", () => {
  const invoice = `lnbc20m1${"q".repeat(60)}`;
  assert.deepEqual(read(` lightning:${invoice.toUpperCase()} `), { as: "invoice", invoice });
  assert.deepEqual(read(`bitcoin:bc1qxy?amount=0.1&lightning=${invoice}`), { as: "invoice", invoice });
  assert.deepEqual(read("$Ada"), { as: "address", address: "ada@cash.app", label: "$Ada on Cash App" });
  assert.deepEqual(read("Ada@Wallet.example"), { as: "address", address: "ada@wallet.example", label: "ada@wallet.example" });
  assert.deepEqual(read("ada@skyjar.example"), { as: "name", name: "ada" });
  assert.deepEqual(read("ada-lovelace"), { as: "name", name: "ada-lovelace" });
  assert.deepEqual(read("https://skyjar.example/pay/a_B-9"), { as: "link", id: "a_B-9" });
  assert.deepEqual(read(BEN), { as: "stellar", address: BEN });
  assert.equal(read("+234 803 123 4567").as, "phone");
});

test("says no to what it cannot pay", () => {
  assert.throws(() => read("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"), /on-chain/);
  assert.throws(() => read("what is this?"), /do not know how to pay/);
  assert.throws(() => read(""), /do not know how to pay/);
  const mistyped = BEN.slice(0, -1) + (BEN.endsWith("A") ? "B" : "A");
  assert.throws(() => read(mistyped), /do not know how to pay/, "a mistyped Stellar address");
});

test("reads Nigerian numbers however they are written", () => {
  const mtn = { number: "+2348031234567", operator: "MTN" };
  for (const text of ["08031234567", "0803 123 4567", "+234 803 123 4567", "2348031234567", "(0803) 123-4567"]) {
    assert.deepEqual(readPhone(text), mtn, text);
  }
  assert.equal(readPhone("0803123456"), null, "too short");
  assert.equal(readPhone("01234567890"), null, "a landline");
});

test("reads an LNURL and notices a typing mistake", () => {
  // The example from LUD-01.
  const code =
    "LNURL1DP68GURN8GHJ7UM9WFMXJCM99E3K7MF0V9CXJ0M385EKVCENXC6R2C35XVUKXEFCV5MKVV34X5EKZD3EV56NYD3HXQURZEPEXEJXXEPNXSCRVWFNV9NXZCN9XQ6XYEFHVGCXXCMYXYMNSERXFQ5FNS";
  assert.equal(
    decodeLnurl(code),
    "https://service.com/api?q=3fc3645b439ce8e7f2553a69e5267081d96dcd340693afabe04be7b0ccd178df",
  );
  assert.throws(() => decodeLnurl(code.replace("DP68", "DP69")), /typing mistake/);
});

test("amounts have to be amounts", () => {
  assert.equal(readUsdc("1.5"), 15_000_000n);
  for (const text of ["0", "0.0", "-1", "ten", "1.00000001"]) assert.throws(() => readUsdc(text), text);
});

test("takes the middle price, and only if enough sources agree", () => {
  assert.equal(agree([100_000, 100_500, 99_900], 2), 100_000);
  assert.equal(agree([100_000, 100_100, 5], 2), 100_000, "one broken source does not matter");
  assert.throws(() => agree([100_000, 90_000], 2), /disagree/);
  assert.throws(() => agree([100_000], 2), /missing/);
  assert.throws(() => agree([], 1), /no price/);
});
