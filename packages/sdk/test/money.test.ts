import assert from "node:assert/strict";
import { test } from "node:test";
import { fromStroops, msatFor, stroopsFor, toStroops } from "../src";

test("reads and writes USDC without losing a stroop", () => {
  for (const [text, stroops] of [
    ["0", 0n],
    ["1", 10_000_000n],
    ["12.5", 125_000_000n],
    ["0.0000001", 1n],
    ["999999999999.9999999", 9_999_999_999_999_999_999n],
  ] as const) {
    assert.equal(toStroops(text), stroops);
    assert.equal(fromStroops(stroops), text);
  }
});

test("refuses anything that is not a plain amount", () => {
  for (const text of ["", "-1", "1e3", "1,000", "0.00000001", "0x10", "NaN", " 1 2 "]) {
    assert.throws(() => toStroops(text), /is not a USDC amount/, text);
  }
});

test("rounds the way that never gives away more than was paid", () => {
  const rate = 1_538_462n;
  const msat = 1_000_001n;
  const owed = stroopsFor(msat, rate);
  assert.ok(owed * rate <= msat * 10_000_000n, "down for the receiver");
  assert.ok(stroopsFor(msatFor(owed, rate), rate) >= owed, "up for the payer");
});
