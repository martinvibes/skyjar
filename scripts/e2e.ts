/**
 * Checks every promise Skyjar makes against a running server: the real contract
 * on Stellar testnet, real Lightning nodes, and wallets made a moment ago.
 *
 *   npm run e2e                                  the server on this machine
 *   npm run e2e -- https://api.example.com       any other one
 *   npm run e2e -- <address> refund cheat        only stories with these words
 *
 * SKYJAR_DEPLOYMENT names the file of a contract of your own.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Asset, Keypair, Operation, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import {
  AgentWallet,
  calls,
  Courier,
  fromHex,
  fromStroops,
  keypairSigner,
  openAccount,
  readPromise,
  sha256,
  Skyjar,
  SkyjarError,
  stellarServer,
  stroopsFor,
  submit,
  TESTNET,
  termsHash,
  toHex,
  toStroops,
  type Activity,
  type Deployment,
  type Deposit,
  type Incoming,
} from "@skyjar/sdk";

const [first, ...rest] = process.argv.slice(2);
const apiUrl = first?.startsWith("http") ? first : "http://127.0.0.1:8788";
const words = first?.startsWith("http") ? rest : process.argv.slice(2);
const { SKYJAR_DEPLOYMENT: file } = process.env;
const deployment = file ? (JSON.parse(readFileSync(file, "utf8")) as Deployment) : TESTNET;

const stories: Record<string, () => Promise<void>> = {
  async "pays a Lightning invoice, and the receipt fits the contract"() {
    const ada = await newPerson();
    const before = await ada.balance();
    const invoice = await ada.sandbox.invoice(5_000, "Coffee");
    const payment = await ada.pay({ to: invoice }, { most: "10" });

    assert.equal(payment.state, "settled", payment.problem ?? "");
    assert.equal(before - (await ada.balance()), toStroops(payment.amount), "exactly the shown amount left the wallet");
    assert.equal(toHex(sha256(fromHex(payment.preimage!))), payment.hash, "the receipt opens the invoice");
    const record = await ada.contract.payment(payment.provider!, payment.hash!);
    assert.equal(record?.state, "settled");
    assert.equal(record?.payer, ada.address);
    await assert.rejects(ada.prepare({ to: invoice }), /already being paid, or was paid/, "and it cannot be paid twice");
  },

  async "pays a Lightning address an amount in dollars"() {
    const ada = await newPerson();
    const { payment, sign } = await ada.prepare({ to: "shop", usdc: "2" });
    const fee = toStroops(payment.amount) - toStroops("2");
    assert.ok(fee > 0n && fee <= toStroops("0.0101"), `2 USDC cost ${payment.amount}`);
    assert.equal((await ada.follow(await ada.confirm({ payment, sign }))).state, "settled");
  },

  async "gets paid in USDC at a Lightning address"() {
    const ben = await newPerson();
    const { name } = await ben.account();
    const offer = await getJson(`${apiUrl}/.well-known/lnurlp/${name}`);
    assert.equal(offer.tag, "payRequest");
    const { pr, verify } = await getJson(`${apiUrl}${new URL(offer.callback).pathname}?amount=4000000`);
    const facts = await ben.contract.invoice(pr);
    assert.equal(facts.descriptionHash, termsHash(offer.metadata), "the invoice signs the offer");
    assert.equal(readPromise(offer.metadata)?.receiver, ben.address, "and the offer promises the money to Ben");

    const before = await ben.balance();
    const incoming = await paidByTestWallet(ben, await ben.incoming(facts.paymentHash));
    assert.equal(incoming.state, "settled", incoming.problem ?? "");
    assert.equal((await ben.balance()) - before, toStroops(incoming.amount));
    assert.equal((await getJson(`${apiUrl}${new URL(verify).pathname}`)).settled, true);
  },

  async "takes one payment on a link, then closes it"() {
    const ben = await newPerson();
    const link = await ben.createLink({ title: "Logo design", usdc: "3", once: true });
    const paid = await paidByTestWallet(ben, await ben.linkInvoice(link.id));
    assert.equal(paid.state, "settled", paid.problem ?? "");
    assert.equal(paid.amount, "3");
    assert.equal((await ben.link(link.id)).open, false);
    await assert.rejects(ben.linkInvoice(link.id), /paid already/);
    assert.equal((await ben.links())[0]?.payments, 1);
  },

  async "sends USDC to someone by name, for free"() {
    const [ada, ben] = [await newPerson(), await newPerson()];
    const before = await ben.balance();
    const { name } = await ben.account();
    const payment = await ada.pay({ to: name, usdc: "12.5" }, { most: "12.5" });
    assert.equal(payment.state, "settled", payment.problem ?? "");
    assert.equal((await ben.balance()) - before, toStroops("12.5"));
    assert.equal((await paymentsOf(ben)).length, 1, "and Ben sees it");
  },

  async "takes USDC from a wallet that has never heard of Skyjar, and pays it back"() {
    const [ada, zoe] = [await newPerson(), Keypair.random()];
    const server = stellarServer(deployment.rpcUrl);
    await openAccount(server, zoe.publicKey());
    const usdc = new Asset("USDC", deployment.issuer);
    const xlm = { sendAsset: Asset.native(), sendMax: "500", destAsset: usdc };
    const { networkPassphrase } = deployment;
    const transaction = new TransactionBuilder(await server.getAccount(zoe.publicKey()), { fee: "10000", networkPassphrase })
      .addOperation(Operation.changeTrust({ asset: usdc }))
      .addOperation(Operation.pathPaymentStrictReceive({ ...xlm, destination: zoe.publicKey(), destAmount: "20" }))
      .addOperation(Operation.payment({ asset: usdc, destination: ada.address, amount: "20" }))
      .setTimeout(60)
      .build();
    transaction.sign(zoe);
    await submit(server, transaction);
    assert.equal(fromStroops(await ada.balance()), "120");
    const deposit = await depositOf(ada);
    assert.deepEqual([deposit.from, deposit.amount], [zoe.publicKey(), "20"], "and Ada's activity says who sent it");

    const payment = await ada.pay({ to: zoe.publicKey(), usdc: "7.5" }, { most: "7.5" });
    assert.equal(payment.state, "settled", payment.problem ?? "");
    assert.equal(fromStroops(await ada.contract.balance(zoe.publicKey())), "7.5");
  },

  async "pays a friend's invoice straight in USDC, and nobody can pay it twice"() {
    const [ada, ben] = [await newPerson(), await newPerson()];
    const before = await ben.balance();
    const asked = await ben.receive({ usdc: "3", note: "Lunch" });
    const payment = await ada.pay({ to: asked.invoice }, { most: "3" });
    assert.equal(payment.state, "settled", payment.problem ?? "");
    assert.equal((await ben.balance()) - before, toStroops("3"));

    const paid = await ben.incoming(asked.hash);
    assert.equal(paid.state, "settled", "Ben's invoice says so too");
    assert.equal(paid.preimage, null, "but gives out no receipt that could be used against the provider");
    assert.equal((await paymentsOf(ben)).length, 1, "and Ben sees it once");
    await assert.rejects(ada.prepare({ to: asked.invoice }), /used or has expired/);
    assert.equal((await ben.sandbox.pay(asked)).status, "failed", "Lightning money for it goes back");
  },

  async "tops up a phone, and gives the money back if that fails"() {
    const ada = await newPerson();
    const good = await ada.pay({ to: "0803 123 4567", ngn: 500 }, { most: "2" });
    assert.equal(good.state, "settled", good.problem ?? "");
    const before = await ada.balance();
    const bad = await ada.pay({ to: "+2348031230000", ngn: 500 }, { most: "2" });
    assert.equal(bad.state, "refunded");
    assert.equal(await ada.balance(), before);
  },

  async "refunds the payer and adds the bond when the provider does nothing"() {
    const ada = await newPerson();
    const before = await ada.balance();
    const payment = await ada.pay({ to: "shop", usdc: "5", drill: true }, { most: "5.1" });
    assert.equal(payment.state, "refunded");
    assert.equal((await ada.balance()) - before, toStroops(payment.bond), "ahead by exactly the bond");
  },

  async "locks the USDC before anyone pays, and the receipt sets it free"() {
    const ben = await newPerson();
    const before = await ben.balance();
    const asked = await ben.receive({ usdc: "2", note: "Locked", locked: true });
    const { nodeId } = await ben.contract.invoice(asked.invoice);
    const provider = (await ben.contract.providerOf(nodeId))!;
    const lock = await ben.contract.lock(provider, asked.hash);
    assert.equal(lock?.state, "open", "the contract has the money before Ben shows the invoice to anyone");
    assert.equal(lock?.receiver, ben.address);
    assert.equal(lock?.amount, toStroops("2"));

    const paid = await paidByTestWallet(ben, asked);
    assert.equal(paid.state, "settled", paid.problem ?? "");
    assert.equal((await ben.balance()) - before, toStroops("2"));
    assert.equal(await ben.contract.receipt(asked.hash), paid.preimage, "the receipt is on Stellar for everyone to see");
  },

  async "pays out of the lock when a provider keeps a locked payment"() {
    const ben = await newPerson();
    const before = await ben.balance();
    const asked = await ben.receive({ usdc: "2", note: "Cheat me", locked: true, drill: true });
    const { preimage: receipt } = await ben.sandbox.pay(asked);
    assert.ok(receipt, "whoever paid has the receipt");
    assert.equal(await ben.balance(), before, "Ben got nothing");

    const { nodeId } = await ben.contract.invoice(asked.invoice);
    const provider = (await ben.contract.providerOf(nodeId))!;
    await (await Courier.hire(deployment)).send(calls.claimLock(deployment, provider, receipt));
    assert.equal((await ben.balance()) - before, toStroops("2"));
    assert.equal((await ben.follow(asked)).state, "made_good");
  },

  async "makes a provider that keeps the money pay a tenth extra"() {
    const ben = await newPerson();
    const before = await ben.balance();
    const asked = await ben.receive({ usdc: "4", note: "Cheat me", drill: true });
    const { preimage: receipt } = await ben.sandbox.pay(asked);
    assert.ok(receipt, "whoever paid has the receipt");
    assert.equal(await ben.balance(), before, "Ben got nothing");
    assert.equal((await ben.incoming(asked.hash)).preimage, null, "and the provider says nothing");

    // Nobody asks the provider. The receipt goes straight to the contract.
    const courier = await Courier.hire(deployment);
    await courier.send(calls.claimUnpaid(deployment, asked.invoice, receipt, asked.terms));
    const owed = stroopsFor(BigInt(asked.msat), readPromise(asked.terms)!.msatPerUsdc);
    assert.equal((await ben.balance()) - before, owed + owed / 10n);
    assert.ok(owed > toStroops("3.9999"), "all of the 4 USDC he asked for");
    assert.equal((await ben.follow(asked)).state, "made_good");
    await assert.rejects(
      courier.send(calls.claimUnpaid(deployment, asked.invoice, receipt, asked.terms)),
      /already has everything/,
      "and only once",
    );
  },

  async "lets a program buy from a paid web service, but not past its allowance"() {
    const skyjar = await newPerson();
    const agent = new AgentWallet(skyjar, { each: "0.05", daily: "0.05" });
    const service = `${apiUrl}/v1/sandbox/price`;
    assert.equal((await fetch(service)).status, 402);
    const answer = (await (await agent.fetch(service)).json()) as { msatPerUsdc: number };
    assert.ok(answer.msatPerUsdc > 0, "paid with USDC, and answered");
    const left = agent.left;
    assert.equal((await agent.fetch(service)).status, 200);
    assert.equal(agent.left, left, "the same receipt works again");

    const pricey = await skyjar.sandbox.invoice(5_000);
    await assert.rejects(agent.pay({ to: pricey }), /more than the 0.05 allowed at once/);
  },

  async "refuses signatures for anything but the payment that was shown"() {
    const [ada, eve] = [await newPerson(), await newPerson()];
    const small = await ada.prepare({ to: "shop", usdc: "1" });
    const large = await ada.prepare({ to: "shop", usdc: "50" });
    await assert.rejects(ada.confirm({ ...small, sign: large.sign }), /not for what you agreed to/, "in the wallet");
    await assert.rejects(eve.confirm(small), /another account/);

    const signed = await ada.confirm(small);
    const entry = xdr.SorobanAuthorizationEntry.fromXdr(large.sign.entry, "base64").toXdr("base64");
    await post(`/v1/payments/${large.payment.id}/signature`, { entry });
    assert.equal((await ada.follow(large.payment)).state, "failed", "an unsigned payment goes nowhere");
    assert.equal((await ada.follow(signed)).state, "settled");
  },
};

await untilReady();
const started = Date.now();
const chosen = Object.entries(stories).filter(([name]) => words.every((word) => name.includes(word)));
const results = await Promise.all(
  chosen.map(async ([name, tell]) => {
    const begin = Date.now();
    const problem = await tell().then(
      () => null,
      (error: unknown) => error,
    );
    console.log(`${problem ? "✗" : "✓"} ${name} (${Math.round((Date.now() - begin) / 1_000)} s)`);
    if (problem) console.log(problem);
    return problem === null;
  }),
);
const passed = results.filter(Boolean).length;
console.log(`\n${passed} of ${results.length} passed in ${Math.round((Date.now() - started) / 1_000)} s, against ${apiUrl}`);
process.exit(passed === results.length ? 0 : 1);

/** A server that was started a moment ago still has accounts to make and a channel to open. */
async function untilReady(): Promise<void> {
  const skyjar = new Skyjar({ apiUrl, deployment });
  for (let tries = 0; ; tries++) {
    const { provider } = (await skyjar.status().catch(() => null)) ?? {};
    if (provider && provider.canPaySats > 0 && provider.canTakeSats > 0) return;
    if (tries === 0) console.log(`Waiting for ${apiUrl} to be ready.`);
    if (tries === 150) throw new Error("It is still not ready after five minutes. Its log says why.");
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

/** Someone with a new wallet, 100 test USDC and a name. */
async function newPerson(): Promise<Skyjar> {
  const signer = keypairSigner(Keypair.random(), deployment.networkPassphrase);
  const person = new Skyjar({ apiUrl, signer, deployment });
  await person.openWallet();
  await Promise.all([person.sandbox.usdc(), person.signIn()]);
  assert.equal(fromStroops(await person.balance()), "100");
  return person;
}

async function paidByTestWallet(receiver: Skyjar, asked: Incoming): Promise<Incoming> {
  const sent = await receiver.sandbox.pay(asked);
  assert.equal(sent.status, "succeeded", sent.reason ?? "");
  return receiver.follow(asked);
}

function isDeposit(one: Activity): one is Deposit {
  return one.type === "deposit";
}

/** What went through Skyjar, without the test dollars that everyone starts with. */
async function paymentsOf(person: Skyjar): Promise<Activity[]> {
  return (await person.activity()).filter((one) => !isDeposit(one));
}

/** The first USDC from outside. The server reads along with Stellar, so it is a few seconds behind. */
async function depositOf(person: Skyjar): Promise<Deposit> {
  for (let tries = 0; tries < 30; tries++) {
    const found = (await person.activity()).filter(isDeposit).find(({ gift }) => !gift);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error("The deposit does not show up in the activity.");
}

async function getJson(url: string): Promise<any> {
  return (await fetch(url)).json();
}

async function post(path: string, body: object): Promise<void> {
  const reply = await fetch(apiUrl + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!reply.ok) throw new SkyjarError(reply.status, "refused", await reply.text());
}
