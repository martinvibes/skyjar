import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import { fromStroops, openAccount, StellarError } from "@skyjar/sdk";
import { unavailable } from "../errors";
import { onRecord, type Chain } from "../stellar/chain";

/** Test XLM to keep at hand, in stroops. The faucet gives 10,000 at a time. */
const ENOUGH_XLM = 20_000_0000000n;
/** The most test XLM to give for a dollar. It took 0.6 in December 2026. */
const MOST_XLM_PER_USDC = 5n;

/**
 * Circle's test USDC, for everyone who wants to try Skyjar. Only Circle can make
 * it, but test XLM is free, and Stellar's own exchange sells one for the other.
 */
export class TestDollars {
  private readonly usdc: Asset;

  constructor(private readonly chain: Chain) {
    this.usdc = new Asset("USDC", chain.deployment.issuer);
  }

  /** Buy USDC and have it arrive at an address, all in one transaction. */
  async buy(address: string, amount: bigint): Promise<string> {
    const swap = Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax: fromStroops(amount * MOST_XLM_PER_USDC),
      destination: address,
      destAsset: this.usdc,
      destAmount: fromStroops(amount),
      source: this.chain.address,
    });
    try {
      return (await this.chain.sendOperations([swap], [this.chain.provider])).hash;
    } catch (error) {
      if (!(error instanceof StellarError)) throw error;
      throw unavailable("No test USDC could be bought just now. Try again, or get some from Circle at faucet.circle.com.");
    }
  }

  /** Get more test XLM when it runs low. */
  async tend(): Promise<void> {
    const { address, server } = this.chain;
    const account = await onRecord(server.getAccountEntry(address));
    if (!account || account.balance >= ENOUGH_XLM) return;
    // The faucet pays every account once. So a new one asks, and leaves us all it got.
    const errand = Keypair.random();
    await openAccount(server, errand.publicKey());
    const handOver = await this.chain.draft(errand, [Operation.accountMerge({ destination: address })]);
    await this.chain.launch(handOver, [errand]);
  }
}
