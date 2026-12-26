/**
 * Signers. The payer signs two things for a Skyjar payment:
 *
 *  1. the Soroban authorization entry that lets the contract pull their USDC
 *     (and nothing else), and
 *  2. the transaction envelope.
 *
 * A local `Keypair` does both. A wallet (Freighter, a hardware key, a
 * passkey) implements the same two methods.
 */
import { Keypair, TransactionBuilder, authorizeEntry, xdr } from "@stellar/stellar-sdk";

export interface SkyjarSigner {
  publicKey(): string;
  /** Sign the transaction envelope; returns the signed envelope XDR. */
  signTransaction(xdrEnvelope: string, networkPassphrase: string): Promise<string> | string;
  /** Sign one Soroban authorization entry for the payer. */
  signAuthEntry(
    entry: xdr.SorobanAuthorizationEntry,
    validUntilLedgerSeq: number,
    networkPassphrase: string,
  ): Promise<xdr.SorobanAuthorizationEntry> | xdr.SorobanAuthorizationEntry;
}

/** Wrap a Stellar Keypair (secret key) as a SkyjarSigner. */
export function keypairSigner(keypair: Keypair): SkyjarSigner {
  return {
    publicKey: () => keypair.publicKey(),
    signTransaction: (envelope, passphrase) => {
      const tx = TransactionBuilder.fromXDR(envelope, passphrase);
      tx.sign(keypair);
      return tx.toXDR();
    },
    signAuthEntry: (entry, validUntil, passphrase) => authorizeEntry(entry, keypair, validUntil, passphrase),
  };
}
