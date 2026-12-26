import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { keypairSigner, Skyjar, SkyjarError, type Payment } from "../src/index";

const signer = keypairSigner(Keypair.random(), Networks.TESTNET);
const skyjar = new Skyjar({ apiUrl: "https://api.example/", signer });
const paying = { type: "payment", id: "p1", state: "paying" } as Payment;

/** Answer requests one after another. A string is a state, a number an error, null no connection. */
function server(t: TestContext, ...answers: (string | number | null)[]) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    asked.push(url);
    const answer = answers.length > 1 ? answers.shift()! : answers[0]!;
    if (answer === null) throw new TypeError("fetch failed");
    if (typeof answer === "number") return Response.json({ error: { code: "x", message: "no" } }, { status: answer });
    return Response.json({ ...paying, state: answer });
  });
  return asked;
}

/** Let time pass until something is done. */
async function pass<T>(t: TestContext, waiting: Promise<T>): Promise<T> {
  let done = false;
  const settled = waiting.finally(() => (done = true));
  settled.catch(() => {});
  while (!done) {
    for (let i = 0; i < 10; i++) await Promise.resolve();
    await new Promise(setImmediate);
    if (!done) t.mock.timers.tick(1_000);
  }
  return settled;
}

test("follows a payment through lost connections and a server that restarts", async (t) => {
  const asked = server(t, "paying", null, 503, 429, "paid", "settled");
  const seen: string[] = [];
  const last = await pass(t, skyjar.follow(paying, ({ state }) => seen.push(state)));
  assert.equal(last.state, "settled");
  assert.deepEqual(seen, ["paid", "settled"]);
  assert.equal(asked[0], "https://api.example/v1/payments/p1");
});

test("stops following something that does not exist, or a server that is gone", async (t) => {
  server(t, 404);
  await assert.rejects(pass(t, skyjar.follow(paying)), (error) => error instanceof SkyjarError && error.status === 404);
  t.mock.timers.reset();
  t.mock.restoreAll();
  const asked = server(t, null);
  await assert.rejects(pass(t, skyjar.follow(paying)), /Could not reach Skyjar/);
  assert.ok(asked.length > 100, `asked ${asked.length} times`);
});

test("never pays more than it was told, or another invoice than the one it was given", async (t) => {
  const offer = (payment: Partial<Payment>) =>
    t.mock.method(globalThis, "fetch", async () => Response.json({ payment: { ...paying, ...payment }, sign: {} }));
  offer({ amount: "10.01", invoice: "lnbcrt1mine" });
  await assert.rejects(skyjar.pay({ to: "lnbcrt1mine" }, { most: "10" }), /costs 10.01 USDC, more than 10/);
  offer({ amount: "10", invoice: "lnbcrt1theirs" });
  for (const to of ["lnbcrt1mine", "LNBCRT1MINE", "lightning:lnbcrt1mine", "bitcoin:bcrt1q?lightning=lnbcrt1mine"]) {
    await assert.rejects(skyjar.pay({ to }, { most: "10" }), /not the invoice you gave/, to);
  }
});
