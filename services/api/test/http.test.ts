/** The server as a client sees it, without a chain or a node behind it. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import { keypairSigner, toBase64, type Account, type OwnPayLink } from "@skyjar/sdk";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import { createServices } from "../src/services";

const config = loadConfig({
  SKYJAR_PROVIDER_SECRET: Keypair.random().secret(),
  SKYJAR_SITE_URL: "https://skyjar.example",
  SKYJAR_DB: ":memory:",
  SKYJAR_BTC_USD: "100000",
});
const app = createApp(createServices(config));

/** Every test is a different visitor, so they do not use up each other's limits. */
let visitor = 0;
function client() {
  const from = `203.0.113.${++visitor}`;
  return async <T>(method: string, path: string, body?: object | string, token?: string, key?: string) => {
    const reply = await app.request(path, {
      method,
      headers: {
        "x-forwarded-for": from,
        ...(body && { "content-type": "application/json" }),
        ...(token && { authorization: `Bearer ${token}` }),
        ...(key && { "idempotency-key": key }),
      },
      body: typeof body === "string" ? body : body && JSON.stringify(body),
    });
    const json = (await reply.json()) as T & { error?: { code: string; message: string } };
    return { status: reply.status, json };
  };
}

async function signIn(call: ReturnType<typeof client>) {
  const signer = keypairSigner(Keypair.random(), Networks.TESTNET);
  const { json: asked } = await call<{ message: string }>("POST", "/v1/session/challenge", { address: signer.address });
  const signature = toBase64(await signer.signMessage(asked.message));
  const { json } = await call<{ token: string; account: Account }>("POST", "/v1/session", { message: asked.message, signature });
  return json;
}

test("signing in opens an account with a name and links of its own", async () => {
  const call = client();
  const { token, account } = await signIn(call);
  assert.equal(account.lightningAddress, `${account.name}@skyjar.example`);

  const { json: me } = await call<Account>("PUT", "/v1/me/name", { name: "ada" }, token);
  assert.equal(me.lightningAddress, "ada@skyjar.example");

  const made = await call<OwnPayLink>("POST", "/v1/me/links", { title: "Logo", usdc: "3" }, token);
  assert.deepEqual([made.status, made.json.usdc, made.json.open], [201, "3", true]);

  const { token: stranger } = await signIn(call);
  assert.equal((await call("DELETE", `/v1/me/links/${made.json.id}`, undefined, stranger)).status, 404);
  assert.equal((await call("DELETE", `/v1/me/links/${made.json.id}`, undefined, token)).status, 200);
  const { json: seen } = await call<OwnPayLink>("GET", `/v1/links/${made.json.id}`);
  assert.deepEqual([seen.open, seen.owner.name, "total" in seen], [false, "ada", false], "strangers do not see what came in");
});

test("a request that comes twice is done once", async () => {
  const call = client();
  const [ada, ben] = [await signIn(call), await signIn(call)];
  const make = (key: string, { token } = ada) => call<OwnPayLink>("POST", "/v1/me/links", { title: "Logo" }, token, key);

  const [first, repeat] = await Promise.all([make("a"), make("a")]);
  assert.equal(first.status, 201);
  assert.deepEqual([repeat, await make("a")], [first, first], "at the same time, and later");
  const others = [await make("b"), await make("a", ben)];
  assert.ok(others.every(({ status, json }) => status === 201 && json.id !== first.json.id), "another key, and another person");
  const { json: links } = await call<OwnPayLink[]>("GET", "/v1/me/links", undefined, ada.token);
  assert.equal(links.length, 2);
});

test("a refusal says what is wrong", async () => {
  const call = client();
  const cases = [
    [await call("GET", "/v1/me"), 401, /Sign in first/],
    [await call("GET", "/v1/nothing"), 404, /nothing here/],
    [await call("GET", "/v1/payments/nope"), 404, /expired/],
    [await call("POST", "/v1/invoices", "not json"), 400, /JSON/],
    [await call("POST", "/v1/invoices", { receiver: "nobody" }), 400, /receiver: not a Stellar address/],
    [await call("POST", "/v1/invoices", { receiver: config.deployment.issuer, usdc: "1" }), 503, /starting up/],
    [await call("POST", "/v1/invoices", { receiver: "x".repeat(70_000) }), 413, /too much/],
    [await call("POST", "/v1/payments", { payer: config.deployment.contract, to: "ada" }), 400, /payer: not a Stellar account/],
  ] as const;
  for (const [{ status, json }, expected, message] of cases) {
    assert.equal(status, expected, json.error?.message);
    assert.match(json.error!.message, message);
  }
});

test("one visitor cannot keep the server busy", async () => {
  const [busy, other] = [client(), client()];
  const ask = { address: Keypair.random().publicKey() };
  for (let i = 0; i < 60; i++) assert.equal((await busy("POST", "/v1/session/challenge", ask)).status, 200);
  assert.equal((await busy("POST", "/v1/session/challenge", ask)).status, 429);
  assert.equal((await other("POST", "/v1/session/challenge", ask)).status, 200, "and others do not notice");
});
