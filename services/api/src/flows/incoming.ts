import {
  calls,
  divideUp,
  fromHex,
  fromStroops,
  isFinal,
  msatFor,
  newSecret,
  plainTerms,
  promiseTerms,
  sha256,
  StellarError,
  STROOPS_PER_USDC,
  stroopsFor,
  termsHash,
  toHex,
  type Call,
  type Incoming,
  type InvoiceRequest,
} from "@skyjar/sdk";
import type { Config } from "../config";
import { badRequest, conflict, notFound, unavailable } from "../errors";
import type { LightningNode } from "../lightning/node";
import type { Provider } from "../money/provider";
import type { Rates } from "../money/rates";
import type { Chain } from "../stellar/chain";
import type { Wallets } from "../stellar/wallets";
import type { IncomingRow, LockRow, Store } from "../store";
import { LEAST_NGN, MOST_NGN, topUp, type Phone } from "./airtime";
import { Flow } from "./flow";
import type { Locks } from "./locks";
import { readUsdc } from "./recipients";

const INVOICE_SECONDS = 15 * 60;
/** Lightning may still bring money for an invoice that has just run out. */
const GRACE_SECONDS = 60;
/** How long an invoice that nobody paid can still be looked at. */
const FORGET_AFTER_MS = 24 * 60 * 60_000;
/** Blocks that must be left before held money goes back by itself, or we do not start delivering. */
const SAFE_BLOCKS = 2;
/** Below this, moving the money costs more than the money. */
export const LEAST_USDC = 100_000n; // 0.01
/** Each drill takes this and a tenth more from the deposit that stands behind everyone else's money. */
const MOST_DRILL = 100_000_000n; // 10
const TOO_LATE = "There was not enough time left to send the USDC safely, so the payer got their money back.";

/** An invoice for someone's wallet, once the price is known. */
interface ForWallet {
  receiver: string;
  msat: number;
  /** What the invoice commits to: who gets USDC, and how much of it per satoshi. */
  terms: string;
  /** What they get. */
  amount: bigint;
  note: string;
  linkId?: string;
  locked?: boolean;
  drill?: boolean;
}

/** An invoice for airtime, paid from any Lightning wallet. */
interface ForPhone {
  phone: Phone;
  ngn: number;
  msat: number;
  terms: string;
}

/**
 * Money coming in. The Lightning payment is only held until the receiver has
 * their USDC. So if the payer has a receipt and the receiver has no USDC, the
 * provider cheated. Then the contract pays the receiver: from the lock, or
 * without one from the provider's deposit.
 */
export class Incomings {
  readonly flow: Flow<IncomingRow>;

  constructor(
    private readonly config: Pick<Config, "feeBps" | "maxPayment">,
    private readonly store: Store,
    private readonly chain: Chain,
    private readonly node: LightningNode,
    private readonly provider: Provider,
    private readonly wallets: Wallets,
    private readonly rates: Rates,
    private readonly locks: Locks,
  ) {
    this.flow = new Flow(store.incoming, {
      waiting: async (row) => (isOver(row) ? { state: "expired" } : { check_at: overAt(row) }),
      expired: (row) => this.forget(row),
      held: (row) => (row.drill ? this.keep(row) : row.phone ? this.topUp(row) : this.deliver(row)),
      delivered: (row) => this.collect(row),
      returning: async (row) => {
        await this.node.giveBack(row.hash);
        return { state: "returned" };
      },
      kept: (row) => this.watchContract(row),
    });
  }

  /** Make an invoice that pays someone in USDC. */
  async create(request: InvoiceRequest & { linkId?: string }): Promise<IncomingRow> {
    const { receiver, linkId, locked, drill, note = "" } = request;
    const { msatPerUsdc, ...price } = await this.price(request);
    const promised = { contract: this.chain.deployment.contract, receiver, msatPerUsdc };
    const text = note || "Paid on Skyjar";
    // A locked invoice carries no promise, or the contract would pay for it twice.
    const terms = locked ? plainTerms(text) : promiseTerms(text, promised);
    return this.issue({ receiver, ...price, note, linkId, locked, drill, terms });
  }

  /** Make an invoice for terms that were agreed on before. */
  async issue({ receiver, msat, amount, terms, note, linkId, locked, drill }: ForWallet): Promise<IncomingRow> {
    if (amount < LEAST_USDC) throw badRequest(`The least you can ask for is ${fromStroops(LEAST_USDC)} USDC.`);
    if (drill && amount > MOST_DRILL) throw badRequest(`A drill can be up to ${fromStroops(MOST_DRILL)} USDC.`);
    const most = locked ? this.config.maxPayment : this.provider.mostToDeliver();
    if (amount > most) throw badRequest(`The most you can ask for right now is ${fromStroops(most)} USDC.`);
    if (msat > this.provider.ready().canTakeMsat) throw unavailable("The provider cannot take that much right now.");
    if (!(await this.wallets.canHoldUsdc(receiver))) throw conflict("This wallet is not ready for USDC yet.");

    const row = await this.prepare({
      receiver,
      msat,
      terms,
      note,
      amount: `${amount}`,
      link_id: linkId ?? null,
      drill: drill ? 1 : 0,
    });
    if (locked) await this.locks.create({ hash: row.hash, receiver, amount, invoiceExpiresAt: row.expires_at });
    return this.store.incoming.insert(row);
  }

  /** Make an invoice that tops up a phone. */
  async issueAirtime({ phone, ngn, msat, terms }: ForPhone): Promise<IncomingRow> {
    if (ngn < LEAST_NGN || ngn > MOST_NGN) {
      throw badRequest(`Airtime goes from ₦${LEAST_NGN} to ₦${MOST_NGN.toLocaleString("en")}.`);
    }
    if (msat > this.provider.ready().canTakeMsat) throw unavailable("The provider cannot take that much right now.");
    const note = `₦${ngn.toLocaleString("en")} airtime for ${phone.number}`;
    const order = { receiver: this.chain.address, msat, terms, note, amount: "0", phone: phone.number, ngn };
    return this.store.incoming.insert(await this.prepare(order));
  }

  /** Have the node make the invoice. Nobody can be shown it before it is on record. */
  private async prepare(
    order: Pick<IncomingRow, "receiver" | "msat" | "terms" | "note" | "amount"> & Partial<IncomingRow>,
  ): Promise<IncomingRow> {
    const preimage = newSecret();
    const hash = toHex(sha256(fromHex(preimage)));
    const { invoice } = await this.node.invoice({
      msat: order.msat,
      hash,
      expirySeconds: INVOICE_SECONDS,
      descriptionHash: termsHash(order.terms),
    });
    const { id: invoice_id } = await this.chain.contract.invoice(invoice);
    const now = Date.now();
    const expires_at = Math.floor(now / 1_000) + INVOICE_SECONDS;
    return {
      hash,
      state: "waiting",
      link_id: null,
      phone: null,
      ngn: null,
      invoice,
      invoice_id,
      preimage,
      expires_at,
      end_tx: null,
      problem: null,
      drill: 0,
      tries: 0,
      check_at: (expires_at + GRACE_SECONDS) * 1_000,
      created_at: now,
      updated_at: now,
      ...order,
    };
  }

  get(hash: string): IncomingRow {
    const row = this.store.incoming.get(hash);
    if (!row) throw notFound("There is no such invoice.");
    return row;
  }

  /** The rate a receiver gets, with our fee already in it. */
  async receiverRate(): Promise<bigint> {
    return divideUp((await this.rates.msatPerUsdc()) * BigInt(10_000 + this.config.feeBps), 10_000n);
  }

  /**
   * Someone on Skyjar sent the USDC straight to the receiver, so there is no
   * delivery in the contract. The secret is thrown away for good: whoever has
   * it could make the provider pay the receiver a second time.
   */
  paidDirectly(hash: string, end_tx: string): void {
    const state = this.store.incoming.get(hash)?.state;
    if (state !== "waiting" && state !== "expired") return;
    this.store.incoming.update(hash, { state: "settled", preimage: null, end_tx, check_at: null, updated_at: Date.now() });
  }

  /** Notice Lightning money that has arrived, and start on it. Nobody pays a finished invoice twice. */
  async watchNode(): Promise<void> {
    for (const { payment_hash } of (await this.node.held()).payments) {
      const row = this.store.incoming.get(payment_hash);
      if (!row || isFinal(row)) await this.node.giveBack(payment_hash);
      if (row?.state !== "waiting") continue;
      const now = Date.now();
      this.store.incoming.update(row.hash, { state: "held", tries: 0, check_at: now, updated_at: now });
      void this.flow.move(row.hash);
    }
  }

  private async price({ usdc, sats }: InvoiceRequest): Promise<{ msat: number; msatPerUsdc: bigint; amount: bigint }> {
    const rate = await this.receiverRate();
    if (sats) return { msat: sats * 1_000, msatPerUsdc: rate, amount: stroopsFor(BigInt(sats) * 1_000n, rate) };
    if (!usdc) throw badRequest("Say how much to ask for.");
    const wanted = readUsdc(usdc);
    // Whole satoshis, because some wallets cannot send less. That moves the rate,
    // which is rounded so that the contract never makes it more than was asked for.
    const msat = divideUp(msatFor(wanted, rate), 1_000n) * 1_000n;
    return { msat: Number(msat), msatPerUsdc: divideUp(msat * STROOPS_PER_USDC, wanted), amount: wanted };
  }

  // --- Steps -------------------------------------------------------------------

  private async forget(row: IncomingRow): Promise<Partial<IncomingRow> | void> {
    const at = overAt(row) + FORGET_AFTER_MS;
    if (Date.now() < at) return { check_at: at };
    this.store.incoming.remove(row.hash);
  }

  private async deliver(row: IncomingRow): Promise<Partial<IncomingRow>> {
    const lock = this.locks.get(row.hash);
    const { height, payments } = await this.node.held();
    const held = payments.find((payment) => payment.payment_hash === row.hash);
    if (!held) {
      return (await this.wasDelivered(row)) ? { state: "settled" } : { state: "returned", problem: TOO_LATE };
    }
    const hasBlocks = held.claim_deadline === null || held.claim_deadline - height >= SAFE_BLOCKS;
    if (!hasBlocks || (lock && !this.locks.hasTime(lock))) {
      return (await this.wasDelivered(row)) ? { state: "delivered" } : { state: "returning", problem: TOO_LATE };
    }
    try {
      await this.chain.send(lock ? this.locks.claimCall(row.preimage!) : this.deliverCall(row), {
        onSend: (end_tx) => this.store.incoming.update(row.hash, { end_tx, updated_at: Date.now() }),
      });
      return { state: "delivered" };
    } catch (error) {
      if (!(error instanceof StellarError) || error.code === undefined) throw error;
      return (await this.isPaid(row)) ? { state: "delivered" } : { state: "returning", problem: error.message };
    }
  }

  private deliverCall({ invoice_id, receiver, amount }: IncomingRow): Call {
    const { deployment, address } = this.chain;
    return calls.deliver(deployment, address, invoice_id, receiver, BigInt(amount));
  }

  /** Whether an earlier try got through. One that is still on its way has to land first, or run out. */
  private async wasDelivered(row: IncomingRow): Promise<boolean> {
    if (row.end_tx) {
      await this.chain.outcome(row.end_tx, row.updated_at).catch((error: unknown) => {
        if (!(error instanceof StellarError)) throw error;
      });
    }
    return this.isPaid(row);
  }

  /** What the contract says: does the receiver have the USDC? */
  private async isPaid({ hash, invoice_id }: IncomingRow): Promise<boolean> {
    if (this.locks.get(hash)) return this.locks.wasClaimed(hash);
    const { nodeId } = this.provider.ready().record;
    return (await this.chain.contract.delivery({ nodeId, id: invoice_id })) !== null;
  }

  private async topUp(row: IncomingRow): Promise<Partial<IncomingRow>> {
    const result = await topUp(row.phone!);
    return result.sent ? { state: "delivered" } : { state: "returning", problem: result.reason };
  }

  /** Take the Lightning money. This is the first moment anyone else learns the secret. */
  private async collect(row: IncomingRow): Promise<Partial<IncomingRow>> {
    if (this.locks.get(row.hash)) await this.locks.wasClaimed(row.hash);
    const taken = await this.node.claim(row.preimage!);
    if (!taken) console.error(`${row.hash}: delivered, but there was no Lightning money left to take`);
    return { state: "settled" };
  }

  /** Drill: take the money and tell nobody, like a provider that steals. */
  private async keep(row: IncomingRow): Promise<Partial<IncomingRow>> {
    await this.node.claim(row.preimage!);
    return { state: "kept" };
  }

  /** After a drill, wait for someone to show the contract the receipt. */
  private async watchContract(row: IncomingRow): Promise<Partial<IncomingRow> | void> {
    if (await this.isPaid(row)) return { state: "made_good" };
  }

  show(row: IncomingRow): Incoming {
    return showIncoming(row, this.locks.get(row.hash));
  }
}

const overAt = (row: IncomingRow) => (row.expires_at + GRACE_SECONDS) * 1_000;
const isOver = (row: IncomingRow) => Date.now() >= overAt(row);

export function showIncoming(row: IncomingRow, lock?: LockRow): Incoming {
  const paid = row.state === "settled" || row.state === "made_good";
  return {
    type: "incoming",
    hash: row.hash,
    state: row.state,
    receiver: row.receiver,
    note: row.note,
    linkId: row.link_id,
    amount: fromStroops(row.amount),
    msat: row.msat,
    invoice: row.invoice,
    terms: row.terms,
    lock: lock ? { until: lock.deadline, tx: lock.lock_tx! } : null,
    expiresAt: row.expires_at,
    // Until the receiver has their USDC, this secret is what keeps the payer's money safe.
    preimage: paid ? row.preimage : null,
    endTx: row.end_tx,
    problem: row.problem,
    drill: row.drill === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
