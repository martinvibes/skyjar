import type { NewPayment, Payment, PaymentRequest } from "./api";
import { isFinal, type Skyjar } from "./client";
import { fromStroops, toStroops } from "./money";

const DAY_MS = 24 * 60 * 60_000;

/** What a program may spend, in USDC, fees included. */
export interface Allowance {
  /** The most one payment may cost. */
  each: string;
  /** The most that may go out in any 24 hours. */
  daily: string;
}

/**
 * A wallet for a program that pays on its own, up to an allowance. It holds
 * nothing but USDC on Stellar, and still can use any web service that answers
 * "402 Payment Required" with a Lightning invoice (the L402 protocol).
 *
 * The allowance stops a program that was talked into spending too much. It does
 * not stop someone who has the key, so only keep in the wallet what you could
 * lose. The count starts again whenever the program does.
 */
export class AgentWallet {
  private readonly each: bigint;
  private readonly daily: bigint;
  private spent: { at: number; stroops: bigint }[] = [];
  /** What to show the services that were paid before, by their address. */
  private readonly passes = new Map<string, string>();

  constructor(
    private readonly wallet: Pick<Skyjar, "prepare" | "confirm" | "follow">,
    { each, daily }: Allowance,
  ) {
    this.each = toStroops(each);
    this.daily = toStroops(daily);
  }

  /** What it may still spend today, in USDC. */
  get left(): string {
    return fromStroops(this.leftToday());
  }

  /** Pay, and wait for the receipt, or for the money to come back. */
  async pay(request: Omit<PaymentRequest, "payer">): Promise<Payment> {
    return this.settle(await this.wallet.prepare(request));
  }

  /** Like `fetch`, except that a service that asks for money gets it. */
  async fetch(url: string | URL, init: RequestInit & { body?: string } = {}): Promise<Response> {
    const { origin, pathname } = new URL(url);
    const service = origin + pathname;
    let reply = await fetch(url, withPass(init, this.passes.get(service)));
    if (reply.status === 401 && this.passes.delete(service)) reply = await fetch(url, init);
    const bill = reply.status === 402 ? readBill(reply.headers.get("www-authenticate") ?? "") : null;
    if (!bill) return reply;

    const prepared = await this.wallet.prepare({ to: bill.invoice });
    if (prepared.payment.kind !== "lightning") {
      throw new Error(`Refused to pay ${origin}: that is a Skyjar wallet's own invoice, and paying it leaves no receipt to show.`);
    }
    const { preimage, problem } = await this.settle(prepared);
    if (!preimage) throw new Error(`Could not pay ${origin}: ${problem ?? "the money came back."}`);
    const pass = `L402 ${bill.macaroon}:${preimage}`;
    this.passes.set(service, pass);
    return fetch(url, withPass(init, pass));
  }

  private async settle(prepared: NewPayment): Promise<Payment> {
    const cost = this.count(toStroops(prepared.payment.amount));
    const signed = await this.wallet.confirm(prepared);
    const payment = await this.wallet.follow(signed, undefined, (latest) => isFinal(latest) || latest.preimage !== null);
    if (payment.state === "refunded" || payment.state === "failed") cost.stroops = 0n;
    return payment;
  }

  /** Counted before paying, so two payments at once cannot both use up the same allowance. */
  private count(stroops: bigint) {
    const left = this.leftToday();
    if (stroops > this.each) {
      throw new Error(`Refused to pay: this costs ${fromStroops(stroops)} USDC, more than the ${fromStroops(this.each)} allowed at once.`);
    }
    if (stroops > left) {
      throw new Error(`Refused to pay: this costs ${fromStroops(stroops)} USDC, and only ${fromStroops(left)} is left for today.`);
    }
    const cost = { at: Date.now(), stroops };
    this.spent.push(cost);
    return cost;
  }

  private leftToday(): bigint {
    this.spent = this.spent.filter(({ at }) => at > Date.now() - DAY_MS);
    return this.spent.reduce((left, { stroops }) => left - stroops, this.daily);
  }
}

/** What an L402 service asks for: pay the invoice, then come back with the macaroon and the receipt. */
function readBill(challenge: string): { macaroon: string; invoice: string } | null {
  if (!/\b(L402|LSAT)\b/i.test(challenge)) return null;
  const macaroon = /\bmacaroon="([^"]+)"/i.exec(challenge)?.[1];
  const invoice = /\binvoice="([^"]+)"/i.exec(challenge)?.[1];
  return macaroon && invoice ? { macaroon, invoice } : null;
}

function withPass(init: RequestInit, pass?: string): RequestInit {
  if (!pass) return init;
  const headers = new Headers(init.headers);
  headers.set("authorization", pass);
  return { ...init, headers };
}
