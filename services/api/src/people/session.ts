import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { fromBase64, messageHash } from "@skyjar/sdk";
import { badRequest, signInFirst } from "../errors";
import { Seal } from "../seal";

const CHALLENGE_MINUTES = 10;
const SESSION_DAYS = 7;

/**
 * Sign-in with a Stellar key: we hand out a text, the wallet signs it. Being
 * signed in lets you read your history and manage your links. It can never move
 * money, because every payment needs its own signature.
 */
export class Sessions {
  private readonly challenges: Seal;
  private readonly tokens: Seal;

  constructor(
    secret: Uint8Array,
    private readonly domain: string,
  ) {
    this.challenges = new Seal(secret, "challenge");
    this.tokens = new Seal(secret, "session");
  }

  /** The text to sign. */
  challenge(address: string): string {
    if (!StrKey.isValidEd25519PublicKey(address)) throw badRequest("That is not a Stellar account.");
    return this.text(address, new Date().toISOString());
  }

  /** Swap a signed text for a token. */
  open(message: string, signature: string): { address: string; token: string; expiresAt: number } {
    const address = /^Account: (G[A-Z2-7]{55})$/m.exec(message)?.[1] ?? "";
    const time = /^Time: (\S+)$/m.exec(message)?.[1] ?? "";
    if (!address || message !== this.text(address, time)) throw signInFirst("That is not a text we wrote.");
    if (Date.now() - Date.parse(time) > CHALLENGE_MINUTES * 60_000) throw signInFirst("That took too long. Sign in again.");
    if (!verify(address, message, signature)) throw signInFirst("The signature does not match.");

    const expiresAt = Date.now() + SESSION_DAYS * 24 * 60 * 60_000;
    return { address, token: `${address}.${expiresAt}.${this.tokens.mark(address, expiresAt)}`, expiresAt };
  }

  /** Who a token belongs to. */
  read(token: string | undefined): string {
    const [address = "", expiresAt = "", mark = ""] = token?.split(".") ?? [];
    if (!this.tokens.matches(mark, address, expiresAt) || Number(expiresAt) < Date.now()) throw signInFirst();
    return address;
  }

  private text(address: string, time: string): string {
    return [
      `Sign in to Skyjar on ${this.domain}. This moves no money.`,
      "",
      `Account: ${address}`,
      `Time: ${time}`,
      `Code: ${this.challenges.mark(address, time)}`,
    ].join("\n");
  }
}

function verify(address: string, message: string, signature: string): boolean {
  try {
    return Keypair.fromPublicKey(address).verify(messageHash(message), fromBase64(signature));
  } catch {
    return false;
  }
}
