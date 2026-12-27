import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { keypairSigner, toBase64 } from "@skyjar/sdk";
import { Links } from "../src/people/links";
import { Names } from "../src/people/names";
import { Sessions } from "../src/people/session";
import { Store } from "../src/store";
import { ADA, BEN, incoming } from "./helpers";

const secret = Buffer.alloc(32, 7);
const sessions = new Sessions(secret, "skyjar.example");
const key = Keypair.random();
const signer = keypairSigner(key, Networks.TESTNET);
const signed = async (message: string, by = signer) => toBase64(await by.signMessage(message));

test("signing our text opens a session", async () => {
  const message = sessions.challenge(signer.address);
  const { address, token } = sessions.open(message, await signed(message));
  assert.equal(address, signer.address);
  assert.equal(sessions.read(token), signer.address);
});

test("nothing else does", async (t) => {
  const message = sessions.challenge(signer.address);
  const thief = keypairSigner(Keypair.random(), Networks.TESTNET);
  const elsewhere = new Sessions(secret, "evil.example").challenge(signer.address);
  const good = await signed(message);
  assert.throws(() => sessions.open(message, "AAAA"), /does not match/);
  await assert.rejects(async () => sessions.open(message, await signed(message, thief)), /does not match/);
  await assert.rejects(async () => sessions.open(elsewhere, await signed(elsewhere)), /not a text we wrote/);
  assert.throws(() => sessions.open(message.replace(signer.address, ADA), good), /not a text we wrote/);

  const { token } = sessions.open(message, good);
  const [, expires, mark] = token.split(".");
  for (const forged of [undefined, "", "a.b.c", `${ADA}.${expires}.${mark}`, `${signer.address}.${Number(expires) + 1}.${mark}`]) {
    assert.throws(() => sessions.read(forged), /Sign in first/);
  }

  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 11 * 60_000 });
  assert.throws(() => sessions.open(message, good), /took too long/);
  t.mock.timers.setTime(Date.now() + 8 * 24 * 60 * 60_000);
  assert.throws(() => sessions.read(token), /Sign in first/);
});

test("names are made up, chosen, kept and never stolen", () => {
  const names = new Names(new Store(":memory:"), "skyjar.example");
  const first = names.ensure(ADA);
  assert.match(first, /^[a-z]+-[a-z]+-\d+$/);
  assert.equal(names.ensure(ADA), first);

  names.choose(ADA, " Ada ");
  assert.equal(names.lightningAddress(ADA), "ada@skyjar.example");
  assert.equal(names.find("ADA"), ADA);
  assert.equal(names.find(first), ADA, "the old name still works");
  assert.throws(() => names.choose(BEN, "ada"), /taken/);
  assert.throws(() => names.choose(BEN, "admin"), /taken/);
  for (const bad of ["ab", "-ada", "ada-", "a--b", "a b c", "<script>", "a".repeat(31)]) {
    assert.throws(() => names.choose(BEN, bad), /A name has/, bad);
  }
  assert.equal(names.lightningAddress(BEN), `${BEN}@skyjar.example`, "everyone has an address");
});

test("there is always another name to make up", (t) => {
  const store = new Store(":memory:");
  const names = new Names(store, "skyjar.example");
  // Every name with a number below 1,000 is taken, as far as the server can tell.
  t.mock.method(names, "find", (name: string) => (Number(name.split("-")[2]) < 1_000 ? BEN : null));
  assert.match(names.ensure(ADA), /^[a-z]+-[a-z]+-\d{4,}$/);
});

test("nobody can take all the names", () => {
  const names = new Names(new Store(":memory:"), "skyjar.example");
  names.ensure(ADA);
  for (let i = 1; i < 10; i++) names.choose(ADA, `ada-${i}`);
  assert.throws(() => names.choose(ADA, "one-more"), /10 names/);
  assert.equal(names.choose(ADA, "ada-1"), "ada-1", "but can go back to an old one");
});

test("a link for one payment closes after one payment", () => {
  const store = new Store(":memory:");
  const links = new Links(store, new Names(store, "skyjar.example"), "https://skyjar.example");
  const once = links.create(ADA, { title: "Logo", usdc: 30_000_000n, once: true });
  const always = links.create(ADA, { title: "Tips", usdc: null, once: false });
  assert.equal(once.url, `https://skyjar.example/pay/${once.id}`);

  store.incoming.insert(incoming({ hash: "01", link_id: once.id, state: "waiting" }));
  assert.equal(links.view(once.id).open, true, "an invoice is not a payment");
  store.incoming.update("01", { state: "delivered" });
  assert.throws(() => links.open(once.id), /paid already/);

  store.incoming.insert(incoming({ hash: "02", link_id: always.id, state: "settled" }));
  store.incoming.insert(incoming({ hash: "03", link_id: always.id, state: "settled" }));
  assert.equal(links.open(always.id).id, always.id);
  assert.deepEqual(links.of(ADA).find(({ id }) => id === always.id)?.total, "10");

  assert.throws(() => links.close(BEN, always.id), /no such link/, "only its owner can close it");
  links.close(ADA, always.id);
  assert.throws(() => links.open(always.id), /closed/);
});
