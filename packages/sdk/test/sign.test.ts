import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Account,
  Address,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  authorizeInvocation,
  xdr,
} from "@stellar/stellar-sdk";
import { keypairSigner, signPayTx } from "../src";


test("signPayTx signs the payer's auth entry and leaves the envelope to the provider", async () => {
  const payer = Keypair.random();
  const provider = Keypair.random();
  const args = new xdr.InvokeContractArgs({
    contractAddress: new Address("CBWHOSF3WHBHZPNPODRI6ZZCLA7YJPB3N7ANFYIWIYKEB34UEGFGQIPO").toScAddress(),
    functionName: "pay",
    args: [],
  });
  const invocation = new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(args),
    subInvocations: [],
  });
  // A valid but unsigned-by-anyone-yet entry addressed to the payer.
  const placeholder = await authorizeInvocation(payer, 5, invocation, payer.publicKey(), Networks.TESTNET);
  const tx = new TransactionBuilder(new Account(provider.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(args), auth: [placeholder] }))
    .setTimeout(60)
    .build();
  const signedXdr = await signPayTx(tx.toXDR(), keypairSigner(payer), payer.publicKey(), {
    networkPassphrase: Networks.TESTNET,
    rpcUrl: "http://127.0.0.1:1",
    validUntilLedgerSeq: 999_999,
  });
  const parsed = TransactionBuilder.fromXDR(signedXdr, Networks.TESTNET);
  const ihf = (parsed as unknown as { tx: xdr.Transaction }).tx.operations()[0].body().invokeHostFunctionOp();
  const entry = ihf.auth()[0];
  const creds = entry.credentials().address();
  assert.equal(creds.signatureExpirationLedger(), 999_999);
  assert.notEqual(creds.signature().switch().name, "scvVoid");
  assert.equal(Address.fromScAddress(creds.address()).toString(), payer.publicKey());
  assert.equal(parsed.signatures.length, 0); // the provider co-signs the envelope at submit
});

test("signPayTx refuses a transaction that is not a contract call", async () => {
  const kp = Keypair.random();
  const tx = new TransactionBuilder(new Account(kp.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: kp.publicKey(), asset: (await import("@stellar/stellar-sdk")).Asset.native(), amount: "1" }))
    .setTimeout(60)
    .build();
  await assert.rejects(() =>
    signPayTx(tx.toXDR(), keypairSigner(kp), kp.publicKey(), { networkPassphrase: Networks.TESTNET, rpcUrl: "http://127.0.0.1:1", validUntilLedgerSeq: 1 }),
  );
});
