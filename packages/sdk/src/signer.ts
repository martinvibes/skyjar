import { authorizeEntry, inspectAuthEntry, TransactionBuilder, xdr, type Keypair } from "@stellar/stellar-sdk";
import { sha256, toHex, utf8 } from "./bytes";
import { toInvocation, type Call } from "./calls";

/**
 * Whoever holds the key: a browser wallet, an embedded wallet, or a keypair on
 * a server. Skyjar never sees the key itself.
 */
export interface Signer {
  readonly address: string;
  /** Sign a transaction, given and returned as base64 XDR. */
  signTransaction(transaction: string): Promise<string>;
  /** Sign a Soroban authorization, given as a base64 `HashIdPreimage`. */
  signAuthEntry(preimage: string): Promise<Uint8Array>;
  /** Sign text as SEP-53 describes. */
  signMessage(message: string): Promise<Uint8Array>;
}

/** Build a signer from anything that can sign 32 bytes with a Stellar key. */
export function hashSigner(
  address: string,
  networkPassphrase: string,
  signHash: (hash: Uint8Array) => Promise<Uint8Array>,
): Signer {
  return {
    address,
    async signTransaction(envelope) {
      const transaction = TransactionBuilder.fromXdr(envelope, networkPassphrase);
      transaction.addSignature(address, toBase64Signature(await signHash(transaction.hash())));
      return transaction.toXdr();
    },
    signAuthEntry: (preimage) => signHash(sha256(xdr.HashIdPreimage.fromXdr(preimage, "base64").toXdr())),
    signMessage: (message) => signHash(messageHash(message)),
  };
}

export function keypairSigner(keypair: Keypair, networkPassphrase: string): Signer {
  return hashSigner(keypair.publicKey(), networkPassphrase, async (hash) => keypair.sign(hash));
}

/** The 32 bytes that SEP-53 signs for a message. */
export function messageHash(message: string): Uint8Array {
  return sha256(utf8(`Stellar Signed Message:\n${message}`));
}

/** An authorization the signer is asked for, as the API sends it. */
export interface AuthRequest {
  /** Base64 `SorobanAuthorizationEntry`, not signed yet. */
  entry: string;
  /** The signature stops working after this ledger. */
  validUntilLedger: number;
}

/**
 * Sign an authorization, but only if it is exactly the call we expect and lets
 * it move exactly the money we expect. The API could be wrong or hacked, and
 * this is the last thing standing in front of the user's balance.
 */
export async function signCall(
  request: AuthRequest,
  expected: { call: Call; allowed?: Call[] },
  signer: Signer,
  networkPassphrase: string,
): Promise<string> {
  const entry = xdr.SorobanAuthorizationEntry.fromXdr(request.entry, "base64");
  if (inspectAuthEntry(entry).address !== signer.address) {
    throw new Error("Refused to sign: this authorization is for another account.");
  }
  if (!entry.rootInvocation.equals(toInvocation(expected.call, expected.allowed))) {
    throw new Error("Refused to sign: this authorization is not for what you agreed to.");
  }
  const signed = await authorizeEntry(
    entry,
    async (preimage) => ({ signature: await signer.signAuthEntry(preimage.toXdr("base64")), publicKey: signer.address }),
    request.validUntilLedger,
    networkPassphrase,
  );
  return signed.toXdr("base64");
}

function toBase64Signature(signature: Uint8Array): string {
  if (signature.length !== 64) throw new Error(`expected a 64-byte signature, got ${toHex(signature)}`);
  return btoa(String.fromCharCode(...signature));
}
