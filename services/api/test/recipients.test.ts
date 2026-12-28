import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Recipients } from "../src/flows/recipients";
import { Links } from "../src/people/links";
import { Names } from "../src/people/names";
import { Store } from "../src/store";
import { ADA, BEN, incoming, payment } from "./helpers";

const DOMAIN = "skyjar.example";
const OURS = "03".repeat(33);
const { hash: HASH } = incoming();
const INVOICE = `lnbcrt50u1${"q".repeat(60)}`;

let store: Store;
let open: Set<string>;
let links: Links;
let recipients: Recipients;

beforeEach(() => {
  store = new Store(":memory:");
  const names = new Names(store, DOMAIN);
  links = new Links(store, names, `https://${DOMAIN}`);
  open = new Set([BEN]);
  const wallets = { canHoldUsdc: async (address: string) => open.has(address) };
  const chain = { contract: { invoice: async () => ({ nodeId: OURS, paymentHash: HASH, msat: 10_000_000n }) } };
  const provider = { ready: () => ({ node: { network: "regtest", node_id: OURS } }) };
  recipients = new Recipients(DOMAIN, store, chain as never, wallets, provider as never, names, links, null);
});

test("a Stellar address that cannot take USDC is refused before anyone sees a price", async () => {
  const to = await recipients.find(BEN);
  assert.equal(to.kind === "usdc" && to.receiver, BEN);
  await assert.rejects(recipients.find(ADA), /cannot take Circle's test USDC yet/);
});

test("an invoice made on Skyjar is paid straight to whoever it is for", async () => {
  store.incoming.insert(incoming({ note: "Logo" }));
  const to = await recipients.find(INVOICE);
  assert.deepEqual([to.kind, to.kind === "usdc" && to.receiver, to.kind === "usdc" && to.usdc], ["usdc", BEN, 50_000_000n]);
});

test("an invoice for airtime is not mistaken for one that pays a person", async () => {
  store.incoming.insert(incoming({ amount: "0", phone: "+2348031234567", ngn: 500 }));
  await assert.rejects(recipients.find(INVOICE), /buys airtime/);
});

test("a price that was agreed on is worthless once somebody else has paid", () => {
  store.incoming.insert(incoming());
  const straight = payment({ kind: "usdc", hash: HASH, receiver: BEN });
  recipients.stillOwed(straight);
  store.incoming.update(HASH, { state: "held" });
  assert.throws(() => recipients.stillOwed(straight), /somebody else/i);

  const { id } = links.create(BEN, { title: "Logo", usdc: 30_000_000n, once: true });
  const throughLink = payment({ kind: "usdc", hash: null, link_id: id, receiver: BEN });
  recipients.stillOwed(throughLink);
  store.payments.insert(payment({ id: "p2", kind: "usdc", state: "submitted", hash: null, link_id: id, receiver: BEN }));
  assert.throws(() => recipients.stillOwed(throughLink), /somebody else/i, "even if theirs is still on its way");
  store.payments.update("p2", { state: "failed" });
  links.close(BEN, id);
  assert.throws(() => recipients.stillOwed(throughLink), /closed/);

  recipients.stillOwed(payment({ hash: "99".repeat(32) }));
});
