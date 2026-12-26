import { badRequest, notFound } from "../errors";
import type { LightningNode, SentPayment } from "../lightning/node";
import type { Store } from "../store";

/** Test networks only: a Lightning wallet that belongs to nobody, so anyone can try both sides. */
export class TestWallet {
  constructor(
    readonly node: LightningNode,
    private readonly store: Store,
  ) {}

  /** An invoice to try paying. */
  async invoice(sats: number, note: string): Promise<string> {
    return (await this.node.invoice({ msat: sats * 1_000, expirySeconds: 3_600, description: note })).invoice;
  }

  /** Pay an invoice, but only one that Skyjar made. */
  async pay(invoice: string): Promise<SentPayment> {
    const [ours] = this.store.incoming.find("invoice = ?", invoice.trim().toLowerCase());
    if (!ours) throw badRequest("The test wallet only pays Skyjar invoices.");
    if (ours.state === "expired") throw badRequest("This invoice has expired.");
    return this.node.pay(ours.invoice);
  }

  async payment(hash: string): Promise<SentPayment> {
    const payment = await this.node.payment(hash);
    if (!payment) throw notFound("The test wallet has not paid that.");
    return payment;
  }
}
