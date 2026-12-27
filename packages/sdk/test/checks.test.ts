import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";
import {
  checkOpening,
  checkPayingStraight,
  checkReceiving,
  invoiceIn,
  promiseTerms,
  termsHash,
  TESTNET,
  type ContractReader,
  type LockRecord,
} from "../src/index";

const BEN = Keypair.random().publicKey();
const EVE = Keypair.random().publicKey();
const NODE = "02".repeat(33);

const promised = { contract: TESTNET.contract, receiver: BEN, msatPerUsdc: 2_000_000n };
const terms = promiseTerms("Lunch", promised);
const lunch = { invoice: "lnbcrt1lunch", terms, amount: "3", lock: null };
const now = Math.floor(Date.now() / 1_000);
const HOUR = 3_600;

/** A contract that reads every invoice as one for 6,000 sats, signed for `description`. */
function contract({ description = terms, deposit = 1_000_000_000n, known = true, leaveAfter = 0, lock = {} } = {}): ContractReader {
  const locked: LockRecord = { receiver: BEN, amount: 30_000_000n, deadline: now + 2 * HOUR, state: "open", ...lock };
  return {
    deployment: TESTNET,
    invoice: async () => ({
      id: "",
      msat: 6_000_000n,
      nodeId: NODE,
      descriptionHash: termsHash(description),
      paymentHash: "ab",
      expiresAt: now + 900,
    }),
    providerOf: async (node: string) => (known && node === NODE ? EVE : null),
    provider: async () => ({ nodeId: NODE, deposit, leaveAfter }),
    lock: async (funder: string, hash: string) => (funder === EVE && hash === "ab" && lock !== null ? locked : null),
  } as Partial<ContractReader> as ContractReader;
}

test("an invoice is only shown when a provider has signed that its money is yours", async () => {
  await checkReceiving(contract(), lunch, BEN, "3");
  await checkReceiving(contract(), lunch, BEN);
  await assert.rejects(checkReceiving(contract(), lunch, EVE, "3"), /promises the money to someone else/);

  const unsigned = { ...lunch, terms: promiseTerms("Lunch", { ...promised, receiver: EVE }) };
  await assert.rejects(checkReceiving(contract(), unsigned, EVE, "3"), /did not sign/, "changed after it was signed");
  await assert.rejects(checkReceiving(contract(), { ...lunch, terms: "[]" }, BEN, "3"), /did not sign/);

  const elsewhere = promiseTerms("Lunch", { ...promised, contract: `C${"A".repeat(55)}` });
  const offer = { ...lunch, terms: elsewhere };
  await assert.rejects(checkReceiving(contract({ description: elsewhere }), offer, BEN, "3"), /did not sign/, "for another contract");
});

test("an invoice is only shown when it is worth what was asked, and a deposit covers it", async () => {
  await checkReceiving(contract(), lunch, BEN, "3.0000009");
  await assert.rejects(checkReceiving(contract(), lunch, BEN, "3.01"), /worth 3 USDC, less than the 3.01/);
  const boast = { ...lunch, amount: "30" };
  await assert.rejects(checkReceiving(contract(), boast, BEN, "3"), /less than the 30/, "also when only the API says so");
  await checkReceiving(contract({ deposit: 33_000_000n }), lunch, BEN, "3");
  await assert.rejects(checkReceiving(contract({ deposit: 32_999_999n }), lunch, BEN, "3"), /deposit/, "with the tenth on top");
  await assert.rejects(checkReceiving(contract({ known: false }), lunch, BEN, "3"), /deposit/);
});

test("a deposit that is about to leave covers nothing", async () => {
  await checkReceiving(contract({ leaveAfter: now + 48 * HOUR }), lunch, BEN);
  await assert.rejects(checkReceiving(contract({ leaveAfter: now + 23 * HOUR }), lunch, BEN), /leaving/);
  await assert.rejects(checkReceiving(contract({ leaveAfter: now - HOUR }), lunch, BEN), /leaving/);
});

test("a locked invoice is only shown when the contract holds the money, for you, for long enough", async () => {
  const locked = { ...lunch, terms: "[]", lock: { until: now + 2 * HOUR, tx: "" } };
  assert.equal(await checkReceiving(contract(), locked, BEN, "3"), "ab");
  await assert.rejects(checkReceiving(contract({ lock: null! }), locked, BEN), /holds no USDC/);
  await assert.rejects(checkReceiving(contract({ known: false }), locked, BEN), /holds no USDC/);
  await assert.rejects(checkReceiving(contract(), locked, EVE), /locked for someone else/);
  await assert.rejects(checkReceiving(contract({ lock: { amount: 29_000_000n } }), locked, BEN), /worth 2.9 USDC/);
  await assert.rejects(checkReceiving(contract({ lock: { state: "claimed" } }), locked, BEN), /not there any more/);
  await assert.rejects(checkReceiving(contract({ lock: { deadline: now + HOUR } }), locked, BEN), /long enough/);
});

test("USDC only goes straight to the person an invoice names", async () => {
  await checkPayingStraight(contract(), lunch, BEN);
  await assert.rejects(checkPayingStraight(contract(), lunch, EVE), /someone else/);
  const locked = { ...lunch, terms: "[]", lock: { until: 0, tx: "" } };
  await checkPayingStraight(contract(), locked, BEN);
  await assert.rejects(checkPayingStraight(contract(), locked, EVE), /someone else/);
});

test("opening a wallet is all that the opening transaction can do", () => {
  const sponsor = EVE;
  const usdc = new Asset("USDC", TESTNET.issuer);
  const opening = (source: string, ...extra: xdr.Operation[]) => {
    const builder = new TransactionBuilder(new Account(source, "1"), { fee: "100", networkPassphrase: Networks.TESTNET });
    const usual = [
      Operation.beginSponsoringFutureReserves({ sponsoredId: BEN, source: sponsor }),
      Operation.createAccount({ destination: BEN, startingBalance: "0", source: sponsor }),
      Operation.changeTrust({ asset: usdc, source: BEN }),
      Operation.endSponsoringFutureReserves({ source: BEN }),
    ];
    for (const operation of [...usual, ...extra]) builder.addOperation(operation);
    return builder.setTimeout(90).build().toXdr();
  };
  const channel = Keypair.random().publicKey();
  checkOpening(opening(channel), BEN, TESTNET);

  const refused = (transaction: string, why: string) =>
    assert.throws(() => checkOpening(transaction, BEN, TESTNET), /more than open your wallet/, why);
  refused(opening(BEN), "the owner pays the fee");
  refused(opening(channel, Operation.payment({ destination: EVE, asset: usdc, amount: "5", source: BEN })), "a payment");
  refused(opening(channel, Operation.setOptions({ signer: { ed25519PublicKey: EVE, weight: 1 }, source: BEN })), "a second key");
  refused(opening(channel, Operation.accountMerge({ destination: EVE, source: BEN })), "the whole account");
  refused(opening(channel, Operation.changeTrust({ asset: new Asset("USDC", EVE), source: BEN })), "another USDC");
  refused(opening(channel, Operation.createAccount({ destination: EVE, startingBalance: "5", source: BEN })), "XLM for someone");
  refused(opening(channel, Operation.beginSponsoringFutureReserves({ sponsoredId: EVE, source: BEN })), "someone else's costs");
  refused(opening(channel, Operation.beginSponsoringFutureReserves({ sponsoredId: BEN, source: BEN })), "their own costs");
});

test("finds the invoice in whatever a wallet copies", () => {
  const invoice = `lnbcrt50u1${"q".repeat(60)}`;
  for (const text of [invoice, ` ${invoice.toUpperCase()} `, `lightning:${invoice}`, `bitcoin:bcrt1qxy?amount=1&lightning=${invoice}`]) {
    assert.equal(invoiceIn(text), invoice, text);
  }
  for (const text of ["ada@wallet.example", "lnurl1dp68", "bitcoin:bc1qxy?amount=1", ""]) assert.equal(invoiceIn(text), null, text);
});
