import { authorizeEntry, inspectAuthEntry, Keypair, rpc, TransactionBuilder, xdr, type Transaction } from "@stellar/stellar-sdk";
import {
  ContractReader,
  outcome,
  simulate,
  submit,
  toHex,
  toOperation,
  tryCall,
  type AuthRequest,
  type Call,
  type Deployment,
  type Submitted,
} from "@skyjar/sdk";
import { badRequest, unavailable } from "../errors";
import { Channels } from "./channels";

/** Paid per operation to get into a ledger, in stroops of XLM. Far above the usual 100. */
const INCLUSION_FEE = "10000";
/** A transaction that has not landed by then never will. */
const TRANSACTION_SECONDS = 60;
/** How long a signature on a contract call stays good, at about 5 seconds a ledger. */
const SIGNATURE_LEDGERS = 36;
const STARTING = "Skyjar is still starting up. Try again in half a minute.";

interface SendOptions {
  /** The part of the call that someone other than the provider signed. */
  signed?: string;
  /** Called with the transaction's hash just before it leaves, so it can be found again after a crash. */
  onSend?: (hash: string) => void;
}

/** Sends transactions to Stellar for the provider. */
export class Chain {
  readonly provider: Keypair;
  readonly contract: ContractReader;
  readonly server: rpc.Server;
  readonly channels: Channels;

  constructor(
    readonly deployment: Deployment,
    providerSecret: string,
  ) {
    this.provider = Keypair.fromSecret(providerSecret);
    this.contract = new ContractReader(deployment);
    this.server = this.contract.server;
    this.channels = new Channels(this.provider, "channel", 10);
  }

  get address(): string {
    return this.provider.publicKey();
  }

  /** What `signer` has to sign for this call. Throws `StellarError` if the call would fail. */
  async askFor(call: Call, signer: string): Promise<AuthRequest> {
    const { result, latestLedger } = await tryCall(this.server, this.deployment.networkPassphrase, call);
    const entry = result?.auth.find((entry) => inspectAuthEntry(entry).address === signer);
    if (!entry) throw new Error(`${call.method} does not need a signature from ${signer}`);
    return { entry: entry.toXdr("base64"), validUntilLedger: latestLedger + SIGNATURE_LEDGERS };
  }

  /** Send a contract call and wait until it is done. */
  async send(call: Call, { signed, onSend }: SendOptions = {}): Promise<Submitted> {
    const auth = await this.signatures(call, signed);
    return this.channels.use(async (channel) => {
      const draft = await this.draft(channel, [toOperation(call, auth)]);
      const ready = rpc.assembleTransaction(draft, await simulate(this.server, draft)).build();
      return this.launch(ready, [channel], onSend);
    });
  }

  /** Send classic operations. Each one names the account it acts for. */
  async sendOperations(operations: xdr.Operation[], signers: Keypair[]): Promise<Submitted> {
    return this.channels.use(async (channel) =>
      this.launch(await this.draft(channel, operations), [channel, ...signers]),
    );
  }

  /** Wait for a transaction that was sent at `sentAt` (Unix milliseconds) and lost sight of. */
  outcome(hash: string, sentAt: number): Promise<Submitted> {
    return outcome(this.server, hash, Math.ceil(sentAt / 1_000) + TRANSACTION_SECONDS);
  }

  async draft(source: Keypair, operations: xdr.Operation[], seconds = TRANSACTION_SECONDS): Promise<Transaction> {
    // Our own accounts are made in the first seconds. Someone can be faster than that.
    const account = await onRecord(this.server.getAccount(source.publicKey()));
    if (!account) throw unavailable(STARTING);
    const builder = new TransactionBuilder(account, {
      fee: INCLUSION_FEE,
      networkPassphrase: this.deployment.networkPassphrase,
    });
    for (const operation of operations) builder.addOperation(operation);
    return builder.setTimeout(seconds).build();
  }

  launch(transaction: Transaction, signers: Keypair[], onSend?: (hash: string) => void): Promise<Submitted> {
    transaction.sign(...signers);
    onSend?.(toHex(transaction.hash()));
    return submit(this.server, transaction);
  }

  /**
   * Every signature a call needs. The provider signs its own part of the call
   * we made here. What came from outside is used only if it is for that same
   * call, down to the last argument. If a call came with a signature, it has to
   * need that signature: otherwise it spends nobody's money but the provider's.
   */
  private async signatures(call: Call, signed?: string): Promise<xdr.SorobanAuthorizationEntry[]> {
    const { networkPassphrase } = this.deployment;
    const { result, latestLedger } = await tryCall(this.server, networkPassphrase, call);
    const needed = result?.auth ?? [];
    const isOurs = (entry: xdr.SorobanAuthorizationEntry) => inspectAuthEntry(entry).address === this.address;

    const given = signed === undefined ? [] : [xdr.SorobanAuthorizationEntry.fromXdr(signed, "base64")];
    const theirs = needed.filter((entry) => !isOurs(entry));
    if (theirs.length !== given.length || !theirs.every((entry, index) => isSameCall(entry, given[index]!))) {
      throw badRequest("That signature is not for this payment.");
    }
    const ours = needed.filter(isOurs).map((entry) =>
      authorizeEntry(entry, this.provider, latestLedger + SIGNATURE_LEDGERS, networkPassphrase),
    );
    return [...given, ...(await Promise.all(ours))];
  }
}

/** What Stellar has on record, or null if there is nothing. Trouble with the connection is not a no. */
export async function onRecord<T>(question: Promise<T>): Promise<T | null> {
  try {
    return await question;
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) return null;
    throw error;
  }
}

function isSameCall(a: xdr.SorobanAuthorizationEntry, b: xdr.SorobanAuthorizationEntry): boolean {
  return inspectAuthEntry(a).address === inspectAuthEntry(b).address && a.rootInvocation.equals(b.rootInvocation);
}
