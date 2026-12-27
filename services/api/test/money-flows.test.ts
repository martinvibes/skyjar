/**
 * What happens to money when something goes wrong halfway. The chain and the
 * node are stand-ins here, so each failure can be put exactly where it hurts.
 * `npm run e2e` runs the same flows for real.
 */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { readPromise, StellarError, stroopsFor, TESTNET, toStroops, type Call } from "@skyjar/sdk";
import { Incomings, showIncoming } from "../src/flows/incoming";
import { Locks } from "../src/flows/locks";
import { Payments } from "../src/flows/payments";
import type { SentPayment } from "../src/lightning/node";
import { Store } from "../src/store";
import { ADA, BEN, incoming, lock, payment } from "./helpers";

const HASH = incoming().hash;

let store: Store;
let sent: string[];
/** What Stellar says to a call, by method. Undefined means it works. */
let refuse: Record<string, Error | undefined>;
let lightning: SentPayment | null;
let held: { payment_hash: string; msat: number; claim_deadline: number | null }[];
let delivered: boolean;
/** What the contract says about a payment or an order. */
let record: { state: "open" | "settled" | "refunded"; payer?: string; deadline?: number } | null;
/** What the contract says about a lock. */
let locked: "open" | "claimed" | "returned" | null;
let events: string[];
/** What the node was asked to keep to when it last paid. */
let limits: { maxBlocks?: number } | undefined;

const chain = {
  address: BEN,
  deployment: TESTNET,
  contract: {
    delivery: async () => (delivered ? { receiver: BEN, amount: 1n } : null),
    payment: async () => record,
    order: async () => record,
    lock: async () => locked && { state: locked },
    invoice: async () => ({ id: "34".repeat(32) }),
  },
  send: async (call: Call, options?: { onSend?: (hash: string) => void }) => {
    options?.onSend?.(`tx-${call.method}`);
    const problem = refuse[call.method];
    if (problem) throw problem;
    if (call.method === "lock") locked = "open";
    if (call.method === "claim_lock") locked = "claimed";
    sent.push(call.method);
    events.push(call.method);
    return { hash: `tx-${call.method}`, ledger: 1, value: null };
  },
  outcome: async (hash: string) => {
    const problem = refuse.outcome;
    if (problem) throw problem;
    return { hash, ledger: 1, value: null };
  },
};
const node = {
  invoice: async () => ({ invoice: "lnbcrt1new" }),
  pay: async (_invoice: string, asked: { maxBlocks?: number }) => {
    limits = asked;
    return lightning;
  },
  payment: async () => lightning,
  held: async () => ({ height: 100, payments: held }),
  claim: async () => (events.push("take the Lightning money"), true),
  giveBack: async (hash: string) => {
    events.push("give the Lightning money back");
    held = held.filter((payment) => payment.payment_hash !== hash);
    return true;
  },
};
const config = { feeBps: 50, bond: 5_000_000n, maxPayment: 10n ** 10n, deadlineSeconds: 3_600, blockSeconds: 600 };
const nothing = {} as never;
const provider = {
  mostToDeliver: () => 10n ** 10n,
  ready: () => ({ canTakeMsat: 10 ** 12, balance: 10n ** 11n, record: { nodeId: "02".repeat(33) } }),
};
const locks = () => new Locks(config, store, chain as never, provider as never);
/** Everything that brings money in, at a price of `msatPerUsdc`. */
const incomings = (msatPerUsdc = 2_000_000n) => {
  const wallets = { canHoldUsdc: async () => true };
  const rates = { msatPerUsdc: async () => msatPerUsdc };
  const parts = [config, store, chain, node, provider, wallets, rates, locks()];
  return new Incomings(...(parts as unknown as ConstructorParameters<typeof Incomings>));
};
const recipients = { stillOwed: () => {} };
const payments = () =>
  new Payments(config, store, chain as never, node as never, nothing, recipients as never, nothing, incomings());

beforeEach((t) => {
  store = new Store(":memory:");
  sent = [];
  events = [];
  refuse = {};
  delivered = false;
  record = { state: "settled" };
  locked = null;
  limits = undefined;
  lightning = { status: "succeeded", preimage: "aa".repeat(32), reason: null };
  held = [{ payment_hash: HASH, msat: 10_000_000, claim_deadline: 103 }];
  if ("mock" in t) t.mock.method(console, "error", () => {});
});

const pay = async (changes: Parameters<typeof payment>[0]) => {
  store.payments.insert(payment(changes));
  await payments().flow.move("p1");
  return store.payments.get("p1")!;
};
const receive = async (changes: Parameters<typeof incoming>[0] = {}) => {
  store.incoming.insert(incoming({ state: "held", ...changes }));
  await incomings().flow.move(HASH);
  return store.incoming.get(HASH)!;
};

test("a signed payment goes all the way", async () => {
  const row = await pay({ state: "submitted", entry: "signed" });
  assert.deepEqual([row.state, row.lock_tx, row.end_tx], ["settled", "tx-pay", "tx-claim"]);
});

test("if Stellar refuses the lock, nothing is paid", async () => {
  refuse.pay = new StellarError("There is not enough USDC in this account.", 10);
  const row = await pay({ state: "submitted", entry: "signed" });
  assert.deepEqual([row.state, row.problem, sent], ["failed", "There is not enough USDC in this account.", []]);
});

test("after a crash, a lock that was on its way is looked up and not sent again", async () => {
  const row = await pay({ state: "submitted", entry: "signed", lock_tx: "tx-before-the-crash" });
  assert.equal(row.state, "settled");
  assert.deepEqual(sent, ["claim"]);
});

const lost = new StellarError("Stellar did not take the transaction in time. Nothing was moved.");

test("a transaction that got lost is a failed payment, not a paid one", async () => {
  refuse.outcome = lost;
  record = null;
  const row = await pay({ state: "submitted", entry: "signed", lock_tx: "tx-lost" });
  assert.deepEqual([row.state, sent], ["failed", []]);
});

test("a transaction that only looked lost goes on: the contract has the money", async () => {
  refuse.outcome = lost;
  const deadline = inMinutes(60);
  record = { state: "open", payer: ADA, deadline };
  const row = await pay({ state: "submitted", entry: "signed", lock_tx: "tx-landed", deadline });
  assert.deepEqual([row.state, sent], ["settled", ["claim"]]);

  record = { state: "open", payer: BEN, deadline };
  store.payments.insert(payment({ id: "p2", state: "submitted", entry: "signed", lock_tx: "tx-lost", deadline }));
  await payments().flow.move("p2");
  assert.equal(store.payments.get("p2")!.state, "failed", "that was somebody else's money");
});

test("a Lightning payment that fails gives the USDC back", async () => {
  lightning = { status: "failed", preimage: null, reason: "No route." };
  const row = await pay({ state: "locked" });
  assert.deepEqual([row.state, row.problem, sent], ["refunded", "No route.", ["cancel_payment"]]);
});

const inMinutes = (minutes: number) => Math.floor(Date.now() / 1_000) + minutes * 60;

test("a Lightning payment that is still going is never cancelled", async () => {
  lightning = { status: "pending", preimage: null, reason: null };
  const row = await pay({ state: "locked", deadline: inMinutes(-1) });
  assert.deepEqual([row.state, sent], ["paying", []]);
});

test("a Lightning payment has to end well before the payer can have a refund", async () => {
  // Otherwise the payer could pay themselves, wait for the refund, and only then take the Lightning money.
  await pay({ state: "locked", deadline: inMinutes(48 * 60) });
  assert.equal(limits!.maxBlocks, 215, "36 of the 48 hours, at 10 minutes a block");
  await payments().flow.move((store.payments.insert(payment({ id: "p2", state: "locked", deadline: inMinutes(30 * 24 * 60) })), "p2"));
  assert.equal(limits!.maxBlocks, 1_008, "and never more than a week");
});

test("with no time left to pay, the USDC goes back", async () => {
  lightning = null;
  const row = await pay({ state: "locked", deadline: inMinutes(5) });
  assert.equal(limits, undefined, "nothing was sent");
  assert.deepEqual([row.state, sent], ["refunded", ["cancel_payment"]]);
  assert.match(row.problem!, /no time left/);
});

test("a receipt is kept until the contract has it", async (t) => {
  t.mock.method(console, "error", () => {});
  refuse.claim = new Error("the network is down");
  const row = await pay({ state: "locked" });
  assert.deepEqual([row.state, row.preimage], ["paid", "aa".repeat(32)]);
  refuse = {};
  await payments().flow.move("p1");
  assert.equal(store.payments.get("p1")!.state, "settled");
});

test("someone else may show the receipt first", async () => {
  refuse.claim = new StellarError("This is already finished.", 3);
  assert.equal((await pay({ state: "paid", preimage: "aa".repeat(32) })).state, "settled");
});

test("a receipt that comes after the refund is not called a success", async () => {
  refuse.claim = new StellarError("This is already finished.", 3);
  record = { state: "refunded" };
  const row = await pay({ state: "paid", preimage: "aa".repeat(32) });
  assert.equal(row.state, "refunded");
  assert.match(row.problem!, /after the deadline/);
});

test("someone else may ask for the refund first", async () => {
  refuse.refund_payment = new StellarError("This is already finished.", 3);
  record = { state: "refunded" };
  assert.equal((await pay({ state: "refunding", drill: 1 })).state, "refunded");
});

test("a provider that gives up too late pays its bond, as it should", async () => {
  refuse.cancel_payment = new StellarError("The deadline has passed.", 5);
  assert.equal((await pay({ state: "cancelling", problem: "No route." })).state, "refunded");
  assert.deepEqual(sent, ["refund_payment"]);
});

test("airtime that cannot be sent is refunded through the contract", async () => {
  const order = { kind: "airtime" as const, state: "locked" as const, order_id: "7", hash: null, invoice: null };
  assert.equal((await pay({ ...order, phone: "+2348031230000" })).state, "refunded");
  assert.deepEqual(sent, ["cancel_order"]);
});

test("the provider's own money is not for others to send", async () => {
  await assert.rejects(payments().create({ payer: chain.address, to: ADA, usdc: "1" }), /cannot pay from this wallet/);
  assert.deepEqual(sent, []);
});

test("a wallet that asks for real bitcoin is refused before anything is locked", async () => {
  const regtest = { ready: () => ({ canPayMsat: 10 ** 12, node: { network: "regtest" } }) };
  const cashApp = { kind: "lightning", label: "$ada", msat: null, invoice: async () => "lnbc50u1real" };
  const rates = { msatPerUsdc: async () => 2_000_000n };
  const parts = [config, store, chain, node, regtest, { find: async () => cashApp }, rates, incomings()];
  const all = parts as unknown as ConstructorParameters<typeof Payments>;
  await assert.rejects(new Payments(...all).create({ payer: ADA, to: "$ada", usdc: "1" }), /real bitcoin/);
});

test("a payment nobody signs is forgotten", async () => {
  store.payments.insert(payment({ state: "signing" }));
  await payments().flow.move("p1");
  assert.equal(store.payments.get("p1"), undefined);
});

test("USDC sent straight to someone on Skyjar pays their invoice, and its secret is gone for good", async () => {
  store.incoming.insert(incoming());
  await pay({ kind: "usdc", state: "submitted", entry: "signed", receiver: BEN, invoice: null, hash: HASH });
  const row = store.incoming.get(HASH)!;
  assert.deepEqual([row.state, row.end_tx], ["settled", "tx-transfer"]);
  assert.equal(row.preimage, null, "with it, the contract would make the provider pay a second time");

  await incomings().watchNode();
  assert.deepEqual(events, ["transfer", "give the Lightning money back"], "nobody can pay it again");
});

test("USDC sent straight to someone does not touch an invoice that Lightning is already paying", async () => {
  store.incoming.insert(incoming({ state: "held" }));
  await pay({ kind: "usdc", state: "submitted", entry: "signed", receiver: BEN, invoice: null, hash: HASH });
  assert.equal(store.incoming.get(HASH)!.state, "held");
  assert.ok(store.incoming.get(HASH)!.preimage);
});

test("whoever asks for an amount gets exactly that, and the contract stands behind it", async () => {
  for (const msatPerUsdc of [2_025_835n, 1_000_003n, 400_001n]) {
    for (const usdc of ["0.01", "1", "3", "12.34", "99.9999999", "500"]) {
      const { amount, msat, terms } = await incomings(msatPerUsdc).create({ receiver: ADA, usdc });
      assert.equal(BigInt(amount), toStroops(usdc));
      assert.equal(msat % 1_000, 0, "in whole satoshis");
      const owed = stroopsFor(BigInt(msat), readPromise(terms)!.msatPerUsdc);
      assert.ok(owed <= BigInt(amount), "nobody can claim more than they were sent");
      assert.ok(owed >= toStroops(usdc) - toStroops(usdc) / 100_000n - 1n, `${usdc}: only ${owed} is promised`);
    }
  }
});

test("a drill cannot empty the deposit that everyone relies on", async () => {
  await incomings().create({ receiver: ADA, usdc: "10", drill: true });
  await assert.rejects(incomings().create({ receiver: ADA, usdc: "10.01", drill: true }), /up to 10 USDC/);
});

test("a locked invoice is shown only once the contract has the USDC, and promises nothing on top", async () => {
  const row = await incomings().create({ receiver: BEN, usdc: "5", locked: true });
  assert.deepEqual(sent, ["lock"]);
  assert.equal(readPromise(row.terms), null, "or the contract would pay for it twice");
  const { lock } = incomings().show(row);
  assert.equal(lock?.tx, "tx-lock");
  assert.ok(lock.until >= row.expires_at + 2 * 3_600, "and it lasts well past the invoice");

  refuse.lock = lost;
  locked = null;
  await assert.rejects(incomings().create({ receiver: BEN, usdc: "5", locked: true }), /could not be locked/);
  assert.equal(store.incoming.find("1").length, 1, "without a lock there is no invoice");
});

test("nobody can have all the provider's USDC locked", async () => {
  for (let i = 0; i < 2; i++) await incomings().create({ receiver: ADA, usdc: "500", locked: true });
  await assert.rejects(incomings().create({ receiver: ADA, usdc: "0.01", locked: true }), /up to 1000 USDC locked at once/);
  // With 9,000 locked and 10,000 left, half of everything is 9,500.
  for (let i = 0; i < 8; i++) store.locks.insert(lock({ hash: `${i}`, receiver: `${i}`, amount: `${10n ** 10n}` }));
  await assert.rejects(incomings().create({ receiver: BEN, usdc: "500.01", locked: true }), /cannot lock that much/);
  await incomings().create({ receiver: BEN, usdc: "500", locked: true });
});

test("a locked payment is made by showing the contract the secret, before Lightning sees it", async () => {
  store.locks.insert(lock());
  locked = "open";
  assert.equal((await receive()).state, "settled");
  assert.deepEqual(events, ["claim_lock", "take the Lightning money"]);
  assert.equal(store.locks.get(HASH)!.state, "claimed");
});

test("a lock that is about to end is not paid out of", async () => {
  store.locks.insert(lock({ deadline: inMinutes(9) }));
  locked = "open";
  assert.equal((await receive()).state, "returned");
  assert.deepEqual(events, ["give the Lightning money back"]);
});

test("locked USDC that nobody paid for comes back after the deadline", async () => {
  locked = "open";
  store.locks.insert(lock());
  await locks().flow.move(HASH);
  assert.deepEqual([store.locks.get(HASH)!.state, sent], ["open", []], "not before");
  store.locks.update(HASH, { deadline: inMinutes(-1) });
  await locks().flow.move(HASH);
  assert.deepEqual([store.locks.get(HASH)!.state, sent], ["returned", ["return_lock"]]);
});

test("a lock that only looked lost is still looked after", async () => {
  refuse.outcome = lost;
  store.locks.insert(lock({ state: "opening" }));
  await locks().flow.move(HASH);
  assert.equal(store.locks.get(HASH)!.state, "failed");
  store.locks.update(HASH, { state: "opening" });
  locked = "open";
  await locks().flow.move(HASH);
  assert.equal(store.locks.get(HASH)!.state, "open");
});

test("money coming in is delivered before the secret is shown", async () => {
  assert.equal((await receive()).state, "settled");
  assert.deepEqual(events, ["deliver", "take the Lightning money"]);
});

test("if the USDC cannot be delivered, the payer gets their money back", async () => {
  refuse.deliver = new StellarError("This account cannot hold USDC yet.", 13);
  const row = await receive();
  assert.deepEqual([row.state, row.problem], ["returned", "This account cannot hold USDC yet."]);
  assert.deepEqual(events, ["give the Lightning money back"]);
});

test("with too little time left, nothing is delivered", async () => {
  held[0]!.claim_deadline = 101;
  assert.equal((await receive()).state, "returned");
  assert.deepEqual(events, ["give the Lightning money back"]);
});

test("a delivery that got through is paid for, even if we find out late", async () => {
  held[0]!.claim_deadline = 101;
  delivered = true;
  assert.equal((await receive({ end_tx: "tx-before-the-crash" })).state, "settled");
  assert.deepEqual(events, ["take the Lightning money"]);
});

test("money that already went back is not delivered for", async () => {
  held = [];
  assert.equal((await receive()).state, "returned");
  assert.deepEqual(events, []);
});

test("a delivery just before a crash is not made twice", async () => {
  refuse.deliver = new StellarError("The receiver already has everything they are owed.", 33);
  delivered = true;
  assert.equal((await receive()).state, "settled");
  assert.deepEqual(events, ["take the Lightning money"]);
});

test("a delivery that Stellar did not answer is tried again", async (t) => {
  t.mock.method(console, "error", () => {});
  refuse.deliver = new Error("the network is down");
  assert.equal((await receive()).state, "held");
  assert.deepEqual(events, [], "and the secret stays secret");
});

test("a cheating provider waits until the contract has made it good", async () => {
  assert.equal((await receive({ drill: 1 })).state, "kept");
  delivered = true;
  await incomings().flow.move(HASH);
  assert.equal(store.incoming.get(HASH)!.state, "made_good");
});

test("keeping quiet about a locked payment gains nothing: the receipt opens the lock", async () => {
  store.locks.insert(lock());
  locked = "open";
  assert.equal((await receive({ drill: 1 })).state, "kept");
  locked = "claimed";
  await incomings().flow.move(HASH);
  assert.equal(store.incoming.get(HASH)!.state, "made_good");
});

test("money that arrives after an invoice has run out goes straight back", async () => {
  store.incoming.insert(incoming({ state: "expired" }));
  await incomings().watchNode();
  assert.deepEqual(events, ["give the Lightning money back"]);
});

test("an invoice nobody paid is forgotten a day later", async () => {
  const hours = (count: number) => Math.floor(Date.now() / 1_000) - count * 3_600;
  store.incoming.insert(incoming({ expires_at: hours(1) }));
  await incomings().flow.move(HASH);
  assert.equal(store.incoming.get(HASH)!.state, "expired");
  store.incoming.update(HASH, { expires_at: hours(25) });
  await incomings().flow.move(HASH);
  assert.equal(store.incoming.get(HASH), undefined);
  await incomings().watchNode();
  assert.deepEqual(events, ["give the Lightning money back"], "and money for it still goes back");
});

test("nobody can be shown the secret before the receiver is paid", () => {
  for (const state of ["waiting", "held", "delivered", "kept", "returning", "returned"] as const) {
    assert.equal(showIncoming(incoming({ state })).preimage, null, state);
  }
  assert.ok(ADA !== BEN);
});
