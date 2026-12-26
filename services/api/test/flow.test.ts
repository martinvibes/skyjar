import assert from "node:assert/strict";
import { test } from "node:test";
import { Flow, type Steps } from "../src/flows/flow";
import { Store, type PaymentRow } from "../src/store";
import { payment } from "./helpers";

function setup(steps: Steps<PaymentRow>) {
  const store = new Store(":memory:");
  return { rows: store.payments, flow: new Flow(store.payments, steps) };
}

test("takes a record from step to step until there is nothing left to do", async () => {
  const { rows, flow } = setup({
    locked: async () => ({ state: "paying" }),
    paying: async () => ({ state: "paid", preimage: "aa" }),
  });
  rows.insert(payment({ state: "locked" }));
  await flow.move("p1");
  const row = rows.get("p1")!;
  assert.deepEqual([row.state, row.preimage, row.check_at], ["paid", "aa", null]);
});

test("waits longer after each try, and starts over once it moves", async () => {
  let ready = false;
  const { rows, flow } = setup({ paying: async () => (ready ? { state: "paid" } : undefined) });
  rows.insert(payment({ state: "paying" }));
  const waits: number[] = [];
  for (let i = 0; i < 30; i++) {
    await flow.move("p1");
    waits.push(rows.get("p1")!.check_at! - Date.now());
  }
  assert.ok(waits[0]! > 900 && waits[0]! <= 1_000, `first ${waits[0]}`);
  assert.ok(waits.at(-1)! > 29_000 && waits.at(-1)! <= 30_000, `last ${waits.at(-1)}`);
  ready = true;
  await flow.move("p1");
  assert.equal(rows.get("p1")!.tries, 0);
});

test("a step that throws is tried again later, and does not stop the others", async (t) => {
  t.mock.method(console, "error", () => {});
  const { rows, flow } = setup({
    paying: async (row) => {
      if (row.id === "p1") throw new Error("the node is down");
      return { state: "paid" };
    },
  });
  rows.insert(payment({ id: "p1", state: "paying", check_at: 0 }));
  rows.insert(payment({ id: "p2", state: "paying", check_at: 1 }));
  flow.tick();
  await new Promise(setImmediate);
  assert.equal(rows.get("p2")!.state, "paid");
  assert.deepEqual([rows.get("p1")!.state, rows.get("p1")!.tries], ["paying", 1]);
});

test("never runs the same record twice at once", async () => {
  let running = 0;
  let most = 0;
  const { rows, flow } = setup({
    paying: async () => {
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return { state: "paid" };
    },
  });
  rows.insert(payment({ state: "paying" }));
  await Promise.all([flow.move("p1"), flow.move("p1"), flow.move("p1")]);
  assert.equal(most, 1);
});
