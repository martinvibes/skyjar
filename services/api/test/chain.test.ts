/** What the provider's key signs. The RPC server is a stand-in that asks for whatever a test wants. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, Address, inspectAuthEntry, Keypair, SorobanDataBuilder, xdr, type Transaction } from "@stellar/stellar-sdk";
import { calls, keypairSigner, payerCall, signCall, TESTNET, toInvocation, type Call, type Payment } from "@skyjar/sdk";
import { Chain } from "../src/stellar/chain";

const ada = Keypair.random();
const provider = Keypair.random();
const terms = { provider: provider.publicKey(), invoice: "lnbcrt1example", receiver: null, airtime: null };
const payment = { ...terms, payer: ada.publicKey(), amount: "10.05", bond: "0.5", deadline: 1_800_000_000 } as Payment;
const agreed = payerCall(TESTNET, payment);

function needs(owner: string, call: Call, allowed: Call[] = []) {
  const credentials = new xdr.SorobanAddressCredentials({
    address: new Address(owner).toScAddress(),
    nonce: 7n,
    signatureExpirationLedger: 0,
    signature: xdr.ScVal.scvVoid(),
  });
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(credentials),
    rootInvocation: toInvocation(call, allowed),
  });
}

function chainThatNeeds(auth: xdr.SorobanAuthorizationEntry[]) {
  const chain = new Chain(TESTNET, provider.secret());
  const sent: Transaction[] = [];
  const answer = { id: "1", latestLedger: 100, events: [], _parsed: true, minResourceFee: "100000", transactionData: new SorobanDataBuilder() };
  Object.assign(chain.server, {
    simulateTransaction: async () => ({ ...answer, result: { auth, retval: xdr.ScVal.scvVoid() } }),
    getAccount: async (address: string) => new Account(address, "1"),
    sendTransaction: async (transaction: Transaction) => (sent.push(transaction), { status: "PENDING", hash: "tx" }),
    getTransaction: async () => ({ status: "SUCCESS", ledger: 101 }),
  });
  return { chain, sent };
}

/** Whose signatures a transaction carries, for what the contract asks. */
function signers([transaction]: Transaction[]): string[] {
  const [operation] = transaction!.operations;
  assert.ok(operation?.type === "invokeHostFunction");
  const signed = (operation.auth ?? []).filter((entry) => {
    const { credentials } = entry;
    return credentials.type === "sorobanCredentialsAddress" && credentials.address.signature.type !== "scvVoid";
  });
  return signed.map((entry) => String(inspectAuthEntry(entry).address));
}

const byAda = () =>
  signCall(
    { entry: needs(ada.publicKey(), agreed.call, agreed.allowed).toXdr("base64"), validUntilLedger: 1_000 },
    agreed,
    keypairSigner(ada, TESTNET.networkPassphrase),
    TESTNET.networkPassphrase,
  );

test("the payer signs their part and the provider its own", async () => {
  const { chain, sent } = chainThatNeeds([
    needs(ada.publicKey(), agreed.call, agreed.allowed),
    needs(provider.publicKey(), agreed.call),
  ]);
  await chain.send(agreed.call, { signed: await byAda() });
  assert.deepEqual(signers(sent), [ada.publicKey(), provider.publicKey()]);
});

test("nobody can have the provider sign as the payer", async () => {
  const theft = calls.transfer(TESTNET, provider.publicKey(), ada.publicKey(), 5_000_000_000n);
  const { chain, sent } = chainThatNeeds([needs(provider.publicKey(), theft)]);
  await assert.rejects(chain.send(theft, { signed: await byAda() }), /not for this payment/);
  const unsigned = needs(provider.publicKey(), theft).toXdr("base64");
  await assert.rejects(chain.send(theft, { signed: unsigned }), /not for this payment/);
  assert.equal(sent.length, 0);
});

test("a signature for something else is refused, and so is a missing one", async () => {
  const other = payerCall(TESTNET, { ...payment, amount: "11" });
  const { chain, sent } = chainThatNeeds([needs(ada.publicKey(), other.call, other.allowed), needs(provider.publicKey(), other.call)]);
  await assert.rejects(chain.send(other.call, { signed: await byAda() }), /not for this payment/);
  await assert.rejects(chain.send(other.call), /not for this payment/);
  assert.equal(sent.length, 0);
});

test("says so when someone comes before its own accounts exist", async () => {
  const { chain } = chainThatNeeds([]);
  Object.assign(chain.server, {
    getAccount: async (address: string) => {
      throw new Error(`Account not found: ${address}`);
    },
  });
  await assert.rejects(chain.draft(provider, []), { status: 503, message: /still starting up/ });
});
