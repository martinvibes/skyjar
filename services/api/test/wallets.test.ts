import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, Asset, Keypair, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";
import { keypairSigner, TESTNET } from "@skyjar/sdk";
import type { Chain } from "../src/stellar/chain";
import { Wallets } from "../src/stellar/wallets";

const { networkPassphrase } = TESTNET;

/** A chain where a transaction counts once it carries its owner's signature. */
function setup() {
  const provider = Keypair.random();
  const open = new Set<string>();
  const trouble: { error: Error | null } = { error: null };
  const chain = {
    provider,
    address: provider.publicKey(),
    deployment: TESTNET,
    server: {
      getTrustline: async (address: string, _asset: Asset) => {
        if (trouble.error) throw trouble.error;
        if (!open.has(address)) throw new Error(`Trustline for USDC not found for ${address}`);
      },
      getAccountEntry: async () => {
        throw new Error("Account not found");
      },
    },
    draft: async (channel: Keypair, operations: xdr.Operation[], seconds: number) => {
      const builder = new TransactionBuilder(new Account(channel.publicKey(), "1"), { fee: "100", networkPassphrase });
      for (const operation of operations) builder.addOperation(operation);
      return builder.setTimeout(seconds).build();
    },
    launch: async (transaction: ReturnType<TransactionBuilder["build"]>) => {
      const owner = transaction.operations.at(-1)!.source!;
      const signed = transaction.signatures.some((one) => Keypair.fromPublicKey(owner).verify(transaction.hash(), one.signature));
      if (!signed) throw new Error("tx_bad_auth");
      open.add(owner);
    },
  };
  return { wallets: new Wallets(chain as unknown as Chain), open, trouble };
}

test("opens a wallet that its owner signed for", async () => {
  const { wallets, open } = setup();
  const ada = keypairSigner(Keypair.random(), networkPassphrase);
  const asked = await wallets.open(ada.address);
  const signed = await ada.signTransaction(asked!);
  await wallets.finish(signed);
  assert.ok(open.has(ada.address));
  assert.equal(await wallets.open(ada.address), null, "nothing left to do");
  await wallets.finish(signed);
});

test("does not open a wallet that someone else signed for", async () => {
  const { wallets, open } = setup();
  const [ada, eve] = [Keypair.random(), Keypair.random()].map((key) => keypairSigner(key, networkPassphrase)) as [any, any];
  const asked = await wallets.open(ada.address);
  await assert.rejects(wallets.finish(await eve.signTransaction(asked!)), /tx_bad_auth/);
  assert.equal(open.size, 0);
  await assert.rejects(wallets.finish(await ada.signTransaction(asked!)), /took too long/, "each one is good for one try");
});

test("people who never sign do not keep others out", async () => {
  const { wallets, open } = setup();
  const strangers = await Promise.all(Array.from({ length: 12 }, () => wallets.open(Keypair.random().publicKey())));
  assert.ok(strangers.every(Boolean));
  const ada = keypairSigner(Keypair.random(), networkPassphrase);
  await wallets.finish(await ada.signTransaction((await wallets.open(ada.address))!));
  assert.ok(open.has(ada.address));
});

test("does not say no when Stellar does not answer", async () => {
  const { wallets, trouble } = setup();
  const address = Keypair.random().publicKey();
  assert.equal(await wallets.canHoldUsdc(address), false);
  trouble.error = new Error("Stellar could not answer: the server is busy");
  await assert.rejects(wallets.canHoldUsdc(address), /busy/);
});
