import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { checkPayingStraight, checkReceiving, invoiceIn, promiseTerms, termsHash, TESTNET, type ContractReader } from "../src/index";

const BEN = Keypair.random().publicKey();
const EVE = Keypair.random().publicKey();
const NODE = "02".repeat(33);

const promised = { contract: TESTNET.contract, receiver: BEN, msatPerUsdc: 2_000_000n };
const terms = promiseTerms("Lunch", promised);
const lunch = { invoice: "lnbcrt1lunch", terms };

/** A contract that reads every invoice as one for 6,000 sats, signed for `description`. */
function contract({ description = terms, deposit = 1_000_000_000n, known = true } = {}): ContractReader {
  return {
    deployment: TESTNET,
    invoice: async () => ({ msat: 6_000_000n, nodeId: NODE, descriptionHash: termsHash(description), paymentHash: "", expiresAt: 0 }),
    providerOf: async (node: string) => (known && node === NODE ? EVE : null),
    provider: async () => ({ nodeId: NODE, deposit, leaveAfter: 0 }),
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
  await checkReceiving(contract({ deposit: 33_000_000n }), lunch, BEN, "3");
  await assert.rejects(checkReceiving(contract({ deposit: 32_999_999n }), lunch, BEN, "3"), /deposit/, "with the tenth on top");
  await assert.rejects(checkReceiving(contract({ known: false }), lunch, BEN, "3"), /deposit/);
});

test("USDC only goes straight to the person an invoice names", async () => {
  await checkPayingStraight(contract(), lunch, BEN);
  await assert.rejects(checkPayingStraight(contract(), lunch, EVE), /someone else/);
  await assert.rejects(checkPayingStraight(contract(), lunch, null), /someone else/);
});

test("finds the invoice in whatever a wallet copies", () => {
  const invoice = `lnbcrt50u1${"q".repeat(60)}`;
  for (const text of [invoice, ` ${invoice.toUpperCase()} `, `lightning:${invoice}`, `bitcoin:bcrt1qxy?amount=1&lightning=${invoice}`]) {
    assert.equal(invoiceIn(text), invoice, text);
  }
  for (const text of ["ada@wallet.example", "lnurl1dp68", "bitcoin:bc1qxy?amount=1", ""]) assert.equal(invoiceIn(text), null, text);
});
