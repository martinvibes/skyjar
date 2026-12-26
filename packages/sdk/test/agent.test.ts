import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { AgentWallet, type NewPayment, type Payment } from "../src/index";

const URL = "https://api.example/price";

/** A wallet whose payments cost what their "to" says and end the way `ending` says. */
function wallet(ending: Partial<Payment> = { state: "paid", preimage: "5ec2e7" }) {
  const paid: string[] = [];
  const kindOf = (to: string) => (to === "lnfriend" ? "usdc" : "lightning");
  return {
    paid,
    prepare: async ({ to }: { to: string }) =>
      ({ payment: { type: "payment", state: "signing", kind: kindOf(to), amount: to.replace("ln", "") } }) as NewPayment,
    confirm: async ({ payment }: NewPayment) => {
      paid.push(payment.amount);
      return payment;
    },
    follow: async <T>(record: T) => ({ ...record, preimage: null, ...ending }) as T,
  };
}

/** A web service that wants `price` first, and answers once it sees the receipt. */
function service(t: TestContext, price: string, scheme = "L402") {
  const seen: (string | null)[] = [];
  let valid = "L402 bWFj:5ec2e7";
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const pass = new Headers(init.headers).get("authorization");
    seen.push(pass);
    if (pass === valid) return Response.json({ answer: 42 });
    if (pass) return new Response("", { status: 401 });
    const challenge = `${scheme} macaroon="bWFj", invoice="ln${price}"`;
    return new Response("", { status: 402, headers: { "www-authenticate": challenge } });
  });
  return { seen, forgetEveryone: () => (valid = "") };
}

test("pays a service that asks for it, shows the receipt, and does not pay twice", async (t) => {
  const { paid, ...purse } = wallet();
  const { seen } = service(t, "0.02");
  const agent = new AgentWallet(purse, { each: "0.05", daily: "1" });
  assert.deepEqual(await (await agent.fetch(URL)).json(), { answer: 42 });
  assert.equal((await agent.fetch(`${URL}?again`)).status, 200);
  assert.deepEqual(paid, ["0.02"]);
  assert.deepEqual(seen, [null, "L402 bWFj:5ec2e7", "L402 bWFj:5ec2e7"]);
  assert.equal(agent.left, "0.98");
});

test("asks again when a service no longer knows it", async (t) => {
  const { paid, ...purse } = wallet();
  const { seen, forgetEveryone } = service(t, "0.02", "LSAT");
  const agent = new AgentWallet(purse, { each: "0.05", daily: "1" });
  await agent.fetch(URL);
  forgetEveryone();
  assert.equal((await agent.fetch(URL)).status, 401, "paid again, and still not let in");
  assert.equal(paid.length, 2);
  assert.equal(seen.length, 5);
});

test("leaves other answers alone", async (t) => {
  const { paid, ...purse } = wallet();
  const agent = new AgentWallet(purse, { each: "1", daily: "1" });
  t.mock.method(globalThis, "fetch", async () => new Response("", { status: 402 }));
  assert.equal((await agent.fetch(URL)).status, 402, "someone who wants money, but not over Lightning");
  assert.deepEqual(paid, []);
});

test("never goes past its allowance, not even with payments at the same time", async (t) => {
  const { paid, ...purse } = wallet();
  const agent = new AgentWallet(purse, { each: "0.4", daily: "1" });
  await assert.rejects(agent.pay({ to: "0.41" }), /0.41 USDC, more than the 0.4 allowed at once/);
  const three = await Promise.allSettled(["0.4", "0.4", "0.4"].map((to) => agent.pay({ to })));
  assert.deepEqual(three.map(({ status }) => status), ["fulfilled", "fulfilled", "rejected"]);
  await assert.rejects(agent.pay({ to: "0.3" }), /only 0.2 is left for today/);
  assert.deepEqual(paid, ["0.4", "0.4"]);

  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 25 * 60 * 60_000 });
  assert.equal(agent.left, "1", "a new day");
});

test("money that came back can be spent again", async (t) => {
  const { paid: _, ...purse } = wallet({ state: "refunded", problem: "Nobody is home." });
  service(t, "0.5");
  const agent = new AgentWallet(purse, { each: "1", daily: "1" });
  await assert.rejects(agent.fetch(URL), /Could not pay https:\/\/api.example: Nobody is home./);
  assert.equal(agent.left, "1");
});

test("does not pay a service that could not give it a receipt", async (t) => {
  const { paid, ...purse } = wallet();
  service(t, "friend");
  await assert.rejects(new AgentWallet(purse, { each: "1", daily: "1" }).fetch(URL), /leaves no receipt/);
  assert.deepEqual(paid, []);
});
