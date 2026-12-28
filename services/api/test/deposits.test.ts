import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, nativeToScVal } from "@stellar/stellar-sdk";
import { TESTNET } from "@skyjar/sdk";
import { Names } from "../src/people/names";
import type { Chain } from "../src/stellar/chain";
import { Deposits, showDeposit } from "../src/stellar/deposits";
import { Store } from "../src/store";
import { ADA, BEN, payment } from "./helpers";

const US = Keypair.random().publicKey();
const ZOE = Keypair.random().publicKey();
const NOW = 30_000;

type Transfer = { ledger?: number; from?: string; to?: string; amount?: bigint; tx?: string; memo?: bigint };

const idOf = (ledger: number, index: number) => `${String(BigInt(ledger) << 32n).padStart(19, "0")}-${String(index).padStart(10, "0")}`;

/** Stellar with these transfers on it, and Ada and Ben with a name. */
function setup(transfers: Transfer[], page = 1_000) {
  const store = new Store(":memory:");
  store.names.insert({ name: "ada", address: ADA, chosen_at: 1 });
  store.names.insert({ name: "ben", address: BEN, chosen_at: 1 });
  const stellar = { transfers, asked: [] as string[], oldestLedger: 1 };
  const events = () =>
    stellar.transfers.map(({ ledger = NOW, from = ZOE, to = ADA, amount = 20_0000000n, tx = "tx", memo }, index) => ({
      id: idOf(ledger, index),
      txHash: tx,
      ledgerClosedAt: "2026-12-28T09:30:00Z",
      topic: [nativeToScVal("transfer", { type: "symbol" }), nativeToScVal(from, { type: "address" }), nativeToScVal(to, { type: "address" }), nativeToScVal("USDC")],
      value: memo === undefined ? nativeToScVal(amount, { type: "i128" }) : nativeToScVal({ amount, to_muxed_id: memo }),
    }));
  const chain = {
    address: US,
    deployment: TESTNET,
    server: {
      getHealth: async () => ({ latestLedger: NOW, oldestLedger: stellar.oldestLedger }),
      getEvents: async ({ cursor }: { cursor: string }) => {
        stellar.asked.push(cursor);
        const found = events().filter(({ id }) => id > cursor).slice(0, page);
        return { events: found, latestLedger: NOW, cursor: found.length === page ? found.at(-1)!.id : idOf(NOW, 9_999_999_999) };
      },
    },
  } as unknown as Chain;
  const watcher = () => new Deposits(store, chain, new Names(store, "skyjar.example"));
  const kept = () => store.deposits.find("1 ORDER BY id").map((row) => showDeposit(row, US));
  return { store, stellar, watcher, kept };
}

test("notices USDC that comes from outside, whatever wallet sent it", async () => {
  const { watcher, kept } = setup([{ tx: "a" }, { tx: "b", amount: 7_5000000n, memo: 443n }]);
  await watcher().watch();
  const [plain, withMemo] = kept();
  assert.deepEqual(plain, {
    type: "deposit",
    id: idOf(NOW, 0),
    state: "settled",
    receiver: ADA,
    from: ZOE,
    amount: "20",
    gift: false,
    tx: "a",
    createdAt: Date.parse("2026-12-28T09:30:00Z"),
  });
  assert.equal(withMemo?.amount, "7.5", "an amount that comes with a memo");
});

test("knows test dollars from other deposits, even before someone has a name", async () => {
  const { watcher, kept } = setup([{ from: US }, { from: US, to: ZOE }]);
  await watcher().watch();
  assert.deepEqual(kept().map(({ receiver, gift }) => [receiver, gift]), [[ADA, true], [ZOE, true]]);
});

test("leaves out what is none of our business, and what is in the activity already", async () => {
  const { store, watcher, kept } = setup([
    { from: ADA, to: ZOE },
    { from: TESTNET.contract, tx: "a payout" },
    { from: US, to: TESTNET.contract, tx: "a bond" },
    { from: BEN, tx: "paid here" },
    { amount: 0n },
  ]);
  store.payments.insert(payment({ kind: "usdc", payer: BEN, receiver: ADA, lock_tx: "paid here" }));
  await watcher().watch();
  assert.deepEqual(kept(), []);
});

test("reads page after page, and goes on from there after a restart", async () => {
  const { stellar, watcher, kept } = setup([{ ledger: NOW - 2 }, { ledger: NOW - 2 }, { ledger: NOW - 1 }], 2);
  await watcher().watch();
  assert.equal(kept().length, 3);
  assert.equal(stellar.asked.length, 2);

  stellar.asked = [];
  await watcher().watch();
  assert.deepEqual(stellar.asked, [idOf(NOW, 9_999_999_999)], "nothing is read twice");
  assert.equal(kept().length, 3);
});

test("starts again as far back as Stellar remembers when its bookmark is too old", async () => {
  const { store, stellar, watcher, kept } = setup([{ ledger: NOW - 5 }]);
  store.bookmarks.insert({ reader: "deposits", cursor: idOf(3, 0) });
  stellar.oldestLedger = NOW - 10;
  await watcher().watch();
  assert.equal(stellar.asked[0], idOf(NOW - 10, 0));
  assert.equal(kept().length, 1);
});

test("a server without people has nothing to look back for", async () => {
  const { store, stellar, watcher } = setup([]);
  for (const name of store.names.keys("1")) store.names.remove(name);
  await watcher().watch();
  assert.equal(stellar.asked[0], idOf(NOW, 0));
});
