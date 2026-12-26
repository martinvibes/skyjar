import { createHmac, timingSafeEqual } from "node:crypto";

type Fact = string | number | bigint;

/**
 * Marks facts that we hand out and want to recognise when they come back, such
 * as "this address is signed in until Friday". Nothing has to be stored.
 */
export class Seal {
  constructor(
    private readonly secret: Uint8Array,
    /** Keeps a mark made for one purpose from working for another. */
    private readonly purpose: string,
  ) {}

  mark(...facts: Fact[]): string {
    const text = JSON.stringify([this.purpose, ...facts.map(String)]);
    return createHmac("sha256", this.secret).update(text).digest("base64url");
  }

  matches(mark: string, ...facts: Fact[]): boolean {
    const expected = Buffer.from(this.mark(...facts));
    const given = Buffer.from(mark);
    return given.length === expected.length && timingSafeEqual(given, expected);
  }
}
