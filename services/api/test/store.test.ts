import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Store } from "../src/store";
import { ADA, BEN, incoming, lock, payment } from "./helpers";

test("payments stay with their contract, and names and links outlive it", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "skyjar-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const open = <T>(contract: string, use: (store: Store) => T) => {
    const store = new Store(join(folder, "test.sqlite"), contract);
    try {
      return use(store);
    } finally {
      store.close();
    }
  };
  open("C1", (store) => {
    store.names.insert({ name: "ada", address: ADA, chosen_at: 1 });
    store.payments.insert(payment());
    store.incoming.insert(incoming());
    store.locks.insert(lock());
    store.deposits.insert({ id: "1", receiver: ADA, sender: BEN, amount: "1", tx: "tx", created_at: 1 });
    store.bookmarks.insert({ reader: "deposits", cursor: "1" });
  });
  const count = ({ names, payments, incoming, locks, deposits, bookmarks }: Store) =>
    [names, payments, incoming, locks, deposits, bookmarks].map((table) => table.keys("1").length);
  assert.deepEqual(open("C1", count), [1, 1, 1, 1, 1, 1], "after a restart");
  assert.deepEqual(open("C2", count), [1, 0, 0, 0, 0, 0], "with a new contract");
});
