import assert from "node:assert/strict";
import { test } from "node:test";
import { Address, inspectAuthEntry, Keypair, Networks, xdr } from "@stellar/stellar-sdk";
import { calls, keypairSigner, messageHash, payerCall, signCall, TESTNET, toHex, toInvocation, type Call, type Payment } from "../src";

const ada = Keypair.random();
const signer = keypairSigner(ada, Networks.TESTNET);
const provider = Keypair.random().publicKey();
const payment = {
  payer: ada.publicKey(),
  provider,
  receiver: null,
  invoice: "lnbcrt1example",
  airtime: null,
  amount: "10.05",
  bond: "0.5",
  deadline: 1_800_000_000,
} as Payment;
const agreed = payerCall(TESTNET, payment);

/** An authorization the way the API sends it, for any call. */
function request(call: Call, allowed: Call[] = [], owner = ada.publicKey()) {
  const entry = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: new Address(owner).toScAddress(),
        nonce: 7n,
        signatureExpirationLedger: 0,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: toInvocation(call, allowed),
  });
  return { entry: entry.toXdr("base64"), validUntilLedger: 1_000 };
}

const sign = (asked: ReturnType<typeof request>) => signCall(asked, agreed, signer, Networks.TESTNET);

test("signs exactly what was agreed", async () => {
  const signed = await sign(request(agreed.call, agreed.allowed));
  assert.equal(inspectAuthEntry(xdr.SorobanAuthorizationEntry.fromXdr(signed, "base64")).address, ada.publicKey());
});

test("refuses every way the request could differ", async () => {
  const lie = (changes: Partial<Payment>) => {
    const { call, allowed } = payerCall(TESTNET, { ...payment, ...changes });
    return request(call, allowed);
  };
  const elsewhere = { ...TESTNET, contract: TESTNET.token };
  const wrong = {
    "a bigger amount": lie({ amount: "10.0500001" }),
    "a smaller bond": lie({ bond: "0" }),
    "another invoice": lie({ invoice: "lnbcrt1other" }),
    "another deadline": lie({ deadline: payment.deadline + 1 }),
    "another provider": lie({ provider: Keypair.random().publicKey() }),
    "a plain transfer": request(calls.transfer(TESTNET, ada.publicKey(), provider, 100_500_000n)),
    "another contract": request(payerCall(elsewhere, payment).call, agreed.allowed),
    "a bigger transfer inside": request(agreed.call, [calls.transfer(TESTNET, ada.publicKey(), TESTNET.contract, 10n ** 12n)]),
    "an extra transfer inside": request(agreed.call, [...agreed.allowed, ...agreed.allowed]),
    "no transfer inside": request(agreed.call),
  };
  for (const [what, asked] of Object.entries(wrong)) {
    await assert.rejects(sign(asked), /not for what you agreed to/, what);
  }
  await assert.rejects(sign(request(agreed.call, agreed.allowed, provider)), /another account/);
});

test("signs messages as SEP-53 describes", async () => {
  // The example from the SEP itself.
  const example = Keypair.fromSecret("SAKICEVQLYWGSOJS4WW7HZJWAHZVEEBS527LHK5V4MLJALYKICQCJXMW");
  const signature = await keypairSigner(example, Networks.TESTNET).signMessage("Hello, World!");
  assert.equal(
    toHex(signature),
    "7cee5d6d885752104c85eea421dfdcb95abf01f1271d11c4bec3fcbd7874dccd6e2e98b97b8eb23b643cac4073bb77de5d07b0710139180ae9f3cbba78f2ba04",
  );
  assert.ok(example.verify(messageHash("Hello, World!"), signature));
});
