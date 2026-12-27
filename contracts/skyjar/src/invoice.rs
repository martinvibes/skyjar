//! Turns an invoice into facts the contract can rely on.

use soroban_sdk::{crypto::Hash, Bytes, BytesN, Env};

use crate::bolt11::{self, ParseError, RawInvoice};
use crate::error::Error;
use crate::types::InvoiceInfo;

/// Check an invoice's checksum and signature, and return what it says.
pub fn verify(env: &Env, invoice: &Bytes) -> Result<InvoiceInfo, Error> {
    let raw = bolt11::parse(&invoice.to_alloc_vec()).map_err(|e| match e {
        ParseError::BadChecksum => Error::InvoiceBadChecksum,
        ParseError::Malformed => Error::InvoiceMalformed,
    })?;
    let digest = env.crypto().sha256(&Bytes::from_slice(env, &raw.message));
    let signer = signer(env, &digest, &raw);
    if raw.node_key.is_some_and(|claimed| claimed != signer) {
        return Err(Error::InvoiceBadSignature);
    }
    Ok(InvoiceInfo {
        id: digest.into(),
        payment_hash: BytesN::from_array(env, &raw.payment_hash),
        msat: raw.msat.unwrap_or(0),
        node_pubkey: BytesN::from_array(env, &signer),
        timestamp: raw.timestamp,
        expiry: raw.expiry,
        description_hash: raw.description_hash.map(|h| BytesN::from_array(env, &h)),
    })
}

/// The compressed public key that made the invoice's signature. The host stops
/// the call if no key could have made it.
fn signer(env: &Env, digest: &Hash<32>, raw: &RawInvoice) -> [u8; 33] {
    let signature = BytesN::from_array(env, &raw.signature);
    let key = env.crypto().secp256k1_recover(digest, &signature, raw.recovery_id).to_array();

    // 0x04 | x | y  becomes  parity of y | x
    let mut compressed = [0u8; 33];
    compressed[0] = 0x02 | (key[64] & 1);
    compressed[1..].copy_from_slice(&key[1..33]);
    compressed
}
