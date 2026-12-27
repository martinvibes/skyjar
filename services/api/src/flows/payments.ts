import { randomBytes } from "node:crypto";
import { xdr } from "@stellar/stellar-sdk";
import {
  calls,
  ContractError,
  divideUp,
  fromStroops,
  SkyjarError,
  StellarError,
  STROOPS_PER_USDC,
  type AuthRequest,
  type Call,
  type Payment,
  type PaymentRequest,
} from "@skyjar/sdk";
import type { Config } from "../config";
import { badRequest, notFound, unavailable } from "../errors";
import type { LightningNode, SentPayment } from "../lightning/node";
import type { Provider } from "../money/provider";
import type { Rates } from "../money/rates";
import type { Chain } from "../stellar/chain";
import type { PaymentRow, Store } from "../store";
import { LEAST_NGN, MOST_NGN, topUp } from "./airtime";
import { Flow } from "./flow";
import type { Incomings } from "./incoming";
import { checkNetwork, readUsdc, type Payable, type Recipients } from "./recipients";

/** A drill has to end while someone is watching. The contract wants at least a minute. */
const DRILL_SECONDS = 75;
/** Longer than any signature we ask for stays valid. */
const UNSIGNED_MS = 5 * 60_000;
/** An invoice must not run out while the payer is still reading. */
const LEAST_INVOICE_SECONDS = 120;
/** The longest a Lightning payment may be stuck, whatever the deadline. */
const MOST_BLOCKS = 1_008;

/** The columns that depend on what is being paid. */
type Terms = Pick<PaymentRow, "amount" | "fee" | "bond"> & Partial<PaymentRow>;

/**
 * Money going out. The payer signs once. After that the contract holds their
 * USDC until there is a receipt, and gives it back if there is none in time.
 */
export class Payments {
  readonly flow: Flow<PaymentRow>;

  constructor(
    private readonly config: Pick<Config, "feeBps" | "bond" | "maxPayment" | "deadlineSeconds" | "blockSeconds">,
    private readonly store: Store,
    private readonly chain: Chain,
    private readonly node: LightningNode,
    private readonly provider: Provider,
    private readonly recipients: Recipients,
    private readonly rates: Rates,
    private readonly incomings: Pick<Incomings, "paidDirectly">,
  ) {
    this.flow = new Flow(store.payments, {
      signing: (row) => this.forget(row),
      submitted: (row) => this.lock(row),
      locked: (row) => (row.drill ? this.stall(row) : this.carryOut(row)),
      paying: async (row) => progress(await this.node.payment(row.hash!)),
      paid: (row) => this.close(row, settle(this.chain, row)),
      cancelling: (row) => this.close(row, cancel(this.chain, row)),
      refunding: (row) => this.close(row, refund(this.chain, row)),
    });
  }

  /** Work out a payment and what the payer has to sign for it. */
  async create(request: PaymentRequest): Promise<{ row: PaymentRow; sign: AuthRequest }> {
    if (request.payer === this.chain.address) throw badRequest("You cannot pay from this wallet. It is the provider's.");
    this.provider.ready();
    const to = await this.recipients.find(request.to);
    const terms = await this.termsFor(to, request);
    const seconds = request.drill ? DRILL_SECONDS : this.config.deadlineSeconds;
    const now = Date.now();
    const row: PaymentRow = {
      id: randomBytes(12).toString("base64url"),
      kind: to.kind,
      state: "signing",
      payer: request.payer,
      recipient: to.label,
      receiver: null,
      link_id: null,
      deadline: Math.floor(now / 1_000) + seconds,
      invoice: null,
      msat: null,
      hash: null,
      order_id: null,
      phone: null,
      operator: null,
      ngn: null,
      entry: null,
      preimage: null,
      lock_tx: null,
      end_tx: null,
      problem: null,
      drill: request.drill ? 1 : 0,
      tries: 0,
      check_at: now + UNSIGNED_MS,
      created_at: now,
      updated_at: now,
      ...terms,
    };
    await this.checkAffordable(row);
    const sign = await this.chain.askFor(payerCall(this.chain, row), row.payer);
    return { row: this.store.payments.insert(row), sign };
  }

  /** Take the payer's signature and get going. */
  submit(id: string, entry: string): PaymentRow {
    const row = this.get(id);
    if (row.state !== "signing") return row;
    try {
      xdr.SorobanAuthorizationEntry.fromXdr(entry, "base64");
    } catch {
      throw badRequest("That is not a signed authorization.");
    }
    this.recipients.stillOwed(row);
    const now = Date.now();
    const signed = this.store.payments.update(id, { state: "submitted", entry, check_at: now, updated_at: now });
    void this.flow.move(id);
    return signed;
  }

  get(id: string): PaymentRow {
    const row = this.store.payments.get(id);
    if (!row) throw notFound("This payment has expired. Start again.");
    return row;
  }

  // --- What it costs -----------------------------------------------------------

  private async termsFor(to: Payable, request: PaymentRequest): Promise<Terms> {
    if (request.drill && to.kind === "usdc") throw badRequest("There is no provider in this payment to misbehave.");
    if (to.kind === "usdc") {
      const amount = to.usdc ?? (await this.wantedUsdc(request));
      if (to.receiver === request.payer) throw badRequest("That is your own wallet.");
      this.checkSize(amount);
      const { receiver, linkId: link_id, invoiceHash: hash } = to;
      return { amount: `${amount}`, fee: "0", bond: "0", receiver, link_id, hash };
    }
    if (to.kind === "airtime") {
      const { ngn } = request;
      if (!ngn || !Number.isInteger(ngn) || ngn < LEAST_NGN || ngn > MOST_NGN) {
        throw badRequest(`Airtime goes from ₦${LEAST_NGN} to ₦${MOST_NGN.toLocaleString("en")}.`);
      }
      const worth = divideUp(BigInt(ngn) * STROOPS_PER_USDC, await this.rates.ngnPerUsdc());
      const order_id = randomBytes(8).readBigUInt64BE().toString();
      return { ...this.withFee(worth), order_id, ngn, phone: to.phone.number, operator: to.phone.operator };
    }

    const rate = await this.rates.msatPerUsdc();
    const msat = to.msat ?? (await this.wantedMsat(request, rate));
    const amounts = this.withFee(divideUp(BigInt(msat) * STROOPS_PER_USDC, rate));
    const { canPayMsat, node } = this.provider.ready();
    if (msat > canPayMsat) {
      throw unavailable(`The most the provider can send right now is ${Math.floor(canPayMsat / 1_000).toLocaleString("en")} sats.`);
    }
    const invoice = await to.invoice(msat, request.note);
    checkNetwork(invoice, node.network);
    // The contract reads the invoice, not us: what it sees is what it will enforce.
    const facts = await this.chain.contract.invoice(invoice);
    if (facts.msat !== BigInt(msat)) throw badRequest("Their wallet asked for a different amount.");
    if (facts.expiresAt < Date.now() / 1_000 + LEAST_INVOICE_SECONDS) {
      throw badRequest("This invoice has expired or is about to. Ask for a new one.");
    }
    return { ...amounts, invoice, msat, hash: facts.paymentHash };
  }

  private withFee(worth: bigint): Terms {
    const fee = divideUp(worth * BigInt(this.config.feeBps), 10_000n);
    this.checkSize(worth + fee);
    return { amount: `${worth + fee}`, fee: `${fee}`, bond: `${this.config.bond}` };
  }

  private checkSize(amount: bigint): void {
    if (amount > this.config.maxPayment) {
      throw badRequest(`The most you can send at once is ${fromStroops(this.config.maxPayment)} USDC.`);
    }
  }

  private async checkAffordable(row: PaymentRow): Promise<void> {
    const balance = await this.chain.contract.balance(row.payer);
    if (balance < BigInt(row.amount)) {
      throw badRequest(`This takes ${fromStroops(row.amount)} USDC and you have ${fromStroops(balance)}.`);
    }
  }

  private async wantedUsdc({ usdc, sats }: PaymentRequest): Promise<bigint> {
    if (usdc) return readUsdc(usdc);
    if (sats) return divideUp(BigInt(sats) * 1_000n * STROOPS_PER_USDC, await this.rates.msatPerUsdc());
    throw badRequest("Say how much to send.");
  }

  /** Whole satoshis, because some wallets cannot take less. */
  private async wantedMsat({ usdc, sats }: PaymentRequest, rate: bigint): Promise<number> {
    if (sats) return sats * 1_000;
    if (!usdc) throw badRequest("Say how much to send.");
    const wanted = Number((readUsdc(usdc) * rate) / STROOPS_PER_USDC / 1_000n) * 1_000;
    if (wanted === 0) throw badRequest("That is less than one satoshi.");
    return wanted;
  }

  // --- Steps -------------------------------------------------------------------

  /** Nobody signed it, so it never happened. */
  private async forget(row: PaymentRow): Promise<void> {
    this.store.payments.remove(row.id);
  }

  private async lock(row: PaymentRow): Promise<Partial<PaymentRow>> {
    let hash = row.lock_tx;
    try {
      if (hash) await this.chain.outcome(hash, row.updated_at);
      else {
        ({ hash } = await this.chain.send(payerCall(this.chain, row), {
          signed: row.entry!,
          onSend: (lock_tx) => this.store.payments.update(row.id, { lock_tx, updated_at: Date.now() }),
        }));
      }
    } catch (error) {
      if (!(error instanceof StellarError || error instanceof SkyjarError)) throw error;
      // A transaction can look lost and still have landed. The contract knows.
      const wasSent = this.store.payments.get(row.id)!.lock_tx !== null;
      if (!wasSent || !(await this.isHeld(row))) return { state: "failed", problem: error.message };
    }
    if (row.kind !== "usdc") return { state: "locked" };
    if (row.hash) this.incomings.paidDirectly(row.hash, hash!);
    return { state: "settled" };
  }

  /** Whether the contract holds the money for this very payment. */
  private async isHeld(row: PaymentRow): Promise<boolean> {
    if (row.kind === "usdc") return false;
    const record = await this.record(row);
    return record?.state === "open" && record.payer === row.payer && record.deadline === row.deadline;
  }

  private record(row: PaymentRow) {
    const { contract, address } = this.chain;
    return row.order_id ? contract.order(address, BigInt(row.order_id)) : contract.payment(address, row.hash!);
  }

  private async carryOut(row: PaymentRow): Promise<Partial<PaymentRow>> {
    if (row.kind === "airtime") {
      const result = await topUp(row.phone!);
      return result.sent ? { state: "paid" } : { state: "cancelling", problem: result.reason };
    }
    // The Lightning payment has to be over, one way or the other, well before the deadline.
    const secondsLeft = row.deadline - Date.now() / 1_000;
    const blocks = Math.floor((secondsLeft * 0.75) / this.config.blockSeconds);
    if (blocks < 1) {
      const started = await this.node.payment(row.hash!);
      if (!started) return { state: "cancelling", problem: "There was no time left to pay it, so you got your USDC back." };
      return progress(started) ?? { state: "paying" };
    }
    const sent = await this.node.pay(row.invoice!, {
      maxBlocks: Math.min(blocks, MOST_BLOCKS),
      maxFeeMsat: Math.max(50_000, Math.ceil(row.msat! / 100)),
    });
    return progress(sent) ?? { state: "paying" };
  }

  /** Drill: do nothing and let the deadline pass, like a provider that disappeared. */
  private async stall(row: PaymentRow): Promise<Partial<PaymentRow>> {
    const over = (row.deadline + 6) * 1_000; // the ledger has to be past the deadline too
    if (Date.now() < over) return { check_at: over };
    return {
      state: "refunding",
      problem: "The provider did nothing, so the contract gave you your USDC back and the provider's bond on top.",
    };
  }

  /** Send the call that ends it. If someone else was first, the contract says how it ended. */
  private async close(row: PaymentRow, call: Call): Promise<Partial<PaymentRow>> {
    try {
      const { hash: end_tx } = await this.chain.send(call);
      return { state: row.state === "paid" ? "settled" : "refunded", end_tx };
    } catch (error) {
      const code = error instanceof StellarError ? error.code : undefined;
      // Too late to give up and keep the bond: the payer gets that too.
      if (row.state === "cancelling" && code === ContractError.DeadlinePassed) return { state: "refunding" };
      if (code !== ContractError.AlreadySettled) throw error;
      if ((await this.record(row))?.state === "settled") return { state: "settled", problem: null };
      return { state: "refunded", problem: row.problem ?? "The receipt came after the deadline, so you got your USDC back." };
    }
  }
}

function progress(sent: SentPayment | null): Partial<PaymentRow> | undefined {
  if (sent?.status === "succeeded") return { state: "paid", preimage: sent.preimage };
  if (sent?.status === "failed") {
    return { state: "cancelling", problem: sent.reason ?? "Their wallet could not be reached, so you got your USDC back." };
  }
  return undefined;
}

/** The call the payer signs. */
function payerCall({ deployment, address }: Chain, row: PaymentRow): Call {
  const terms = { payer: row.payer, amount: BigInt(row.amount), bond: BigInt(row.bond), deadline: row.deadline };
  switch (row.kind) {
    case "usdc":
      return calls.transfer(deployment, row.payer, row.receiver!, terms.amount);
    case "airtime":
      return calls.order(deployment, { ...terms, id: BigInt(row.order_id!), seller: address });
    case "lightning":
      return calls.pay(deployment, { ...terms, provider: address, invoice: row.invoice! });
  }
}

function settle({ deployment, address }: Chain, row: PaymentRow): Call {
  if (row.order_id) return calls.settleOrder(deployment, address, BigInt(row.order_id));
  return calls.claim(deployment, address, row.preimage!);
}

function cancel({ deployment, address }: Chain, row: PaymentRow): Call {
  if (row.order_id) return calls.cancelOrder(deployment, address, BigInt(row.order_id));
  return calls.cancelPayment(deployment, address, row.hash!);
}

function refund({ deployment, address }: Chain, row: PaymentRow): Call {
  if (row.order_id) return calls.refundOrder(deployment, address, BigInt(row.order_id));
  return calls.refundPayment(deployment, address, row.hash!);
}

export function showPayment(row: PaymentRow, provider: string): Payment {
  return {
    type: "payment",
    id: row.id,
    kind: row.kind,
    state: row.state,
    payer: row.payer,
    provider: row.kind === "usdc" ? null : provider,
    recipient: row.recipient,
    receiver: row.receiver,
    amount: fromStroops(row.amount),
    fee: fromStroops(row.fee),
    bond: fromStroops(row.bond),
    deadline: row.deadline,
    invoice: row.invoice,
    msat: row.msat,
    hash: row.hash,
    preimage: row.preimage,
    airtime: row.order_id
      ? { order: row.order_id, phone: row.phone!, operator: row.operator!, ngn: row.ngn! }
      : null,
    lockTx: row.lock_tx,
    endTx: row.end_tx,
    problem: row.problem,
    drill: row.drill === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
