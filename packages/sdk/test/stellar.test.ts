import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { openAccount, stellarServer } from "../src/index";

const HEALTHY = { result: { status: "healthy" } };
const BUSY = { error: { code: -32_603, message: "the server is busy" } };

const SILENCE = null;
const NETWORK = (host = "") => ({ result: { friendbotUrl: `http://${host}/faucet`, passphrase: "Test", protocolVersion: "27" } });

/** A new account, and its record as the testnet gives it. */
const ADDRESS = "GBJILUUYFFVABFIQKNKMLWMLWNS6TTCVJC7TUMCEQEIMTRFNE6ZJZR6D";
const ACCOUNT = {
  result: {
    latestLedger: 6_477_087,
    entries: [
      {
        key: "AAAAAAAAAABShdKYKWoAlRBTVMXZi7Nl6cxVSL86MESBEMnErSeynA==",
        xdr: "AAAAAAAAAABShdKYKWoAlRBTVMXZi7Nl6cxVSL86MESBEMnErSeynAAAABdIdugAAGLVHwAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAA",
        lastModifiedLedgerSeq: 6_477_087,
      },
    ],
  },
};
const NO_ACCOUNT = { result: { latestLedger: 6_477_086, entries: [] } };

type Answer = object | number | null | typeof NETWORK;

/** A Stellar RPC server that gives these answers in turn. A number is an HTTP status, `SILENCE` never answers. */
async function answering(t: TestContext, ...answers: Answer[]) {
  const asked: string[] = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    asked.push(body ? JSON.parse(body).method : request.url);
    const next = answers.length > 1 ? answers.shift() : answers[0];
    const answer = typeof next === "function" ? next(request.headers.host) : next;
    if (answer === SILENCE) return;
    response.writeHead(typeof answer === "number" ? answer : 200, { "content-type": "application/json" });
    response.end(JSON.stringify({ jsonrpc: "2.0", id: 1, ...(typeof answer === "object" && answer) }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const { port } = server.address() as AddressInfo;
  return { stellar: stellarServer(`http://127.0.0.1:${port}`), asked };
}

test("asks Stellar again when its server stumbles", async (t) => {
  const { stellar, asked } = await answering(t, BUSY, 503, HEALTHY);
  assert.equal((await stellar.getHealth()).status, "healthy");
  assert.equal(asked.length, 3);
});

test("does not wait long for an answer that never comes", async (t) => {
  const { stellar, asked } = await answering(t, SILENCE, HEALTHY);
  const started = Date.now();
  assert.equal((await stellar.getHealth()).status, "healthy");
  assert.equal(asked.length, 2);
  assert.ok(Date.now() - started < 5_000, `took ${Date.now() - started} ms`);
});

test("gives up with a real error that says what Stellar said", async (t) => {
  const { stellar, asked } = await answering(t, BUSY);
  await assert.rejects(stellar.getHealth(), (error) => error instanceof Error && /is busy/.test(error.message));
  assert.equal(asked.length, 3);
});

test("does not repeat a question that was wrong", async (t) => {
  const { stellar, asked } = await answering(t, { error: { code: -32_602, message: "invalid parameters" } });
  await assert.rejects(stellar.getHealth(), /invalid parameters/);
  assert.equal(asked.length, 1);
});

test("asks a faucet once, and looks for the account when the answer gets lost", async (t) => {
  const { stellar, asked } = await answering(t, NETWORK, 503, NO_ACCOUNT, ACCOUNT);
  await openAccount(stellar, ADDRESS);
  assert.deepEqual(asked, ["getNetwork", `/faucet?addr=${ADDRESS}`, "getLedgerEntries", "getLedgerEntries"]);
});
