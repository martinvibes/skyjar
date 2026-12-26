import { Asset, Keypair, Operation, StrKey, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { fromStroops, toHex } from "@skyjar/sdk";
import { badRequest, conflict, unavailable } from "../errors";
import type { Chain } from "./chain";
import { Channels } from "./channels";

/** How long someone has to sign for their new wallet. */
const SIGNING_SECONDS = 90;

interface Opening {
  transaction: Transaction;
  channel: Keypair;
  timer: NodeJS.Timeout;
}

/**
 * Opens wallets. Stellar wants an account to exist and to accept USDC before
 * it can hold any, and both cost XLM. The provider puts up that XLM, so people
 * start with nothing and sign once.
 */
export class Wallets {
  readonly channels: Channels;
  private readonly usdc: Asset;
  private readonly issuer: Keypair | null;
  private readonly openings = new Map<string, Opening>();

  constructor(
    private readonly chain: Chain,
    issuerSecret?: string,
  ) {
    // Its own channels: people who never sign must not hold up payments.
    this.channels = new Channels(chain.provider, "wallets", 12);
    this.usdc = new Asset("USDC", chain.deployment.issuer);
    this.issuer = issuerSecret ? Keypair.fromSecret(issuerSecret) : null;
    if (this.issuer && this.issuer.publicKey() !== chain.deployment.issuer) {
      throw new Error("SKYJAR_ISSUER_SECRET is not the key that issues this deployment's USDC");
    }
  }

  get canMint(): boolean {
    return this.issuer !== null;
  }

  /** Whether USDC can be sent to an address. Contracts can always hold it. */
  async canHoldUsdc(address: string): Promise<boolean> {
    if (StrKey.isValidContract(address)) return true;
    return found(this.chain.server.getTrustline(address, this.usdc));
  }

  /** The transaction that opens a wallet, for its owner to sign. Null when there is nothing left to do. */
  async open(address: string): Promise<string | null> {
    if (!StrKey.isValidEd25519PublicKey(address)) throw badRequest("That is not a Stellar account.");
    if (await this.canHoldUsdc(address)) return null;
    // When it is busy, whoever has been thinking the longest has to start again.
    // Otherwise a few people who never sign would keep everyone else out.
    const [oldest] = this.openings.keys();
    if (oldest && this.openings.size >= this.channels.keys.length) this.forget(oldest);

    const exists = await this.exists(address);
    const channel = await this.channels.borrow();
    try {
      const sponsor = this.chain.address;
      const transaction = await this.chain.draft(
        channel,
        [
          Operation.beginSponsoringFutureReserves({ sponsoredId: address, source: sponsor }),
          ...(exists ? [] : [Operation.createAccount({ destination: address, startingBalance: "0", source: sponsor })]),
          Operation.changeTrust({ asset: this.usdc, source: address }),
          Operation.endSponsoringFutureReserves({ source: address }),
        ],
        SIGNING_SECONDS,
      );
      const id = toHex(transaction.hash());
      const timer = setTimeout(() => this.forget(id), SIGNING_SECONDS * 1_000).unref();
      this.openings.set(id, { transaction, channel, timer });
      return transaction.toXdr();
    } catch (error) {
      this.channels.giveBack(channel);
      throw error;
    }
  }

  /** Finish opening a wallet. Only the owner's signature is taken from `signed`; the rest is our own copy. */
  async finish(signed: string): Promise<void> {
    const given = TransactionBuilder.fromXdr(signed, this.chain.deployment.networkPassphrase);
    const id = toHex(given.hash());
    const opening = this.openings.get(id);
    if (!opening) {
      const owner = given.operations.at(-1)?.source;
      // Signed twice, such as in two tabs. The wallet is open, so all is well.
      if (owner && (await this.canHoldUsdc(owner))) return;
      throw conflict("That took too long. Open the wallet again.");
    }
    clearTimeout(opening.timer);
    this.openings.delete(id);
    try {
      for (const signature of given.signatures) opening.transaction.addDecoratedSignature(signature);
      await this.chain.launch(opening.transaction, [opening.channel, this.chain.provider]);
    } finally {
      this.channels.giveBack(opening.channel);
    }
  }

  /** Test networks only: make USDC out of nothing. */
  async mint(address: string, amount: bigint): Promise<string> {
    if (!this.issuer) throw unavailable("Test USDC is not available here.");
    const payment = Operation.payment({
      destination: address,
      asset: this.usdc,
      amount: fromStroops(amount),
      source: this.issuer.publicKey(),
    });
    return (await this.chain.sendOperations([payment], [this.issuer])).hash;
  }

  /** Let the provider's own account hold USDC. */
  async openOwn(): Promise<void> {
    if (await this.canHoldUsdc(this.chain.address)) return;
    const trust = Operation.changeTrust({ asset: this.usdc, source: this.chain.address });
    await this.chain.sendOperations([trust], [this.chain.provider]);
  }

  exists(address: string): Promise<boolean> {
    return found(this.chain.server.getAccountEntry(address));
  }

  /** Give up on an opening that nobody signed. */
  private forget(id: string): void {
    const opening = this.openings.get(id);
    if (!opening) return;
    clearTimeout(opening.timer);
    this.openings.delete(id);
    this.channels.giveBack(opening.channel);
  }
}

/** Whether Stellar has this on record. Trouble with the connection is not a no. */
async function found(record: Promise<unknown>): Promise<boolean> {
  try {
    await record;
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) return false;
    throw error;
  }
}
