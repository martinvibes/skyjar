import { fromHex, sha256, toHex } from "@skyjar/sdk";
import type { Seal } from "../seal";
import type { TestWallet } from "./test-wallet";

const SATS = 21;
const PASS_SECONDS = 60 * 60;

/**
 * Test networks only: today's prices behind a small bill, so that a program has
 * something to buy. It asks the way L402 does: an invoice comes with a pass,
 * and the pass works for an hour once the invoice's receipt is shown with it.
 *
 * To a client the pass is a black box, so ours is a sealed note and not a real macaroon.
 */
export class PaidPrice {
  constructor(
    private readonly wallet: TestWallet,
    private readonly seal: Seal,
  ) {}

  async bill(): Promise<string> {
    const { invoice, payment_hash: hash } = await this.wallet.bill(SATS, "An hour of prices");
    const until = Math.floor(Date.now() / 1_000) + PASS_SECONDS;
    const pass = `${hash}.${until}.${this.seal.mark(hash, until)}`;
    return `L402 macaroon="${Buffer.from(pass).toString("base64")}", invoice="${invoice}"`;
  }

  /** Whether this `Authorization` holds a pass of ours and the receipt that goes with it. */
  accepts(credential: string): boolean {
    const [, pass = "", receipt = ""] = /^(?:L402|LSAT) ([\w+/=]+):([0-9a-f]{64})$/i.exec(credential) ?? [];
    const [hash = "", until = "", mark = ""] = Buffer.from(pass, "base64").toString().split(".");
    const ours = this.seal.matches(mark, hash, until) && Number(until) > Date.now() / 1_000;
    return ours && toHex(sha256(fromHex(receipt))) === hash;
  }
}
