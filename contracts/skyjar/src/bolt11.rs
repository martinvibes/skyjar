//! BOLT11 invoice parser.
//!
//! Pure Rust with no host calls. It checks the bech32 checksum, reads the
//! amount and the fields the contract needs, and returns the signature with the
//! exact bytes it covers. Recovering the node key is left to `invoice.rs`.
//!
//! It is stricter than a wallet has to be. An invoice that repeats a field, or
//! gives one an odd length, could be read one way here and another way by the
//! Lightning node that pays it, so those are refused.

use alloc::vec::Vec;

const CHARSET: &[u8; 32] = b"qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const MAX_LENGTH: usize = 7089;
const CHECKSUM_WORDS: usize = 6;
const TIMESTAMP_WORDS: usize = 7;
const SIGNATURE_WORDS: usize = 104;
const DEFAULT_EXPIRY: u64 = 3600;

/// Longest first: signet's `tbs` also starts with testnet's `tb`.
const NETWORKS: [&[u8]; 5] = [b"bcrt", b"tbs", b"bc", b"tb", b"sb"];

const PAYMENT_HASH: u8 = 1;
const EXPIRY: u8 = 6;
const NODE_KEY: u8 = 19;
const DESCRIPTION_HASH: u8 = 23;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RawInvoice {
    pub payment_hash: [u8; 32],
    /// Thousandths of a satoshi, or `None` when the invoice leaves it open.
    pub msat: Option<u64>,
    pub timestamp: u64,
    /// Seconds after `timestamp`.
    pub expiry: u64,
    pub description_hash: Option<[u8; 32]>,
    /// The key the invoice claims to be signed with, when it names one.
    pub node_key: Option<[u8; 33]>,
    /// The bytes the signature covers, before hashing.
    pub message: Vec<u8>,
    pub signature: [u8; 64],
    pub recovery_id: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ParseError {
    Malformed,
    BadChecksum,
}

use ParseError::{BadChecksum, Malformed};

pub fn parse(invoice: &[u8]) -> Result<RawInvoice, ParseError> {
    let text = lowercase(invoice)?;
    let split = text.iter().rposition(|&b| b == b'1').ok_or(Malformed)?;
    let (prefix, data) = (&text[..split], &text[split + 1..]);
    let words = to_words(data)?;
    if checksum(prefix, &words) != 1 {
        return Err(BadChecksum);
    }

    // timestamp | fields | signature | checksum
    let signed_len = words.len().checked_sub(SIGNATURE_WORDS + CHECKSUM_WORDS).ok_or(Malformed)?;
    if signed_len < TIMESTAMP_WORDS {
        return Err(Malformed);
    }
    let (signed, rest) = words.split_at(signed_len);
    let signature = to_bytes(&rest[..SIGNATURE_WORDS])?;
    let recovery_id = u32::from(signature[64]);
    if recovery_id > 3 {
        return Err(Malformed);
    }

    let fields = read_fields(&signed[TIMESTAMP_WORDS..])?;
    let mut message = prefix.to_vec();
    message.extend(to_bytes_padded(signed));

    Ok(RawInvoice {
        payment_hash: fields.payment_hash.ok_or(Malformed)?,
        msat: read_amount(prefix)?,
        timestamp: to_number(&signed[..TIMESTAMP_WORDS])?,
        expiry: fields.expiry.unwrap_or(DEFAULT_EXPIRY),
        description_hash: fields.description_hash,
        node_key: fields.node_key,
        message,
        signature: signature[..64].try_into().map_err(|_| Malformed)?,
        recovery_id,
    })
}

#[derive(Default)]
struct Fields {
    payment_hash: Option<[u8; 32]>,
    description_hash: Option<[u8; 32]>,
    node_key: Option<[u8; 33]>,
    expiry: Option<u64>,
}

/// Each field is a type word, two length words, then that many words of data.
fn read_fields(mut words: &[u8]) -> Result<Fields, ParseError> {
    let mut fields = Fields::default();
    while let [kind, high, low, rest @ ..] = words {
        let len = usize::from(*high) * 32 + usize::from(*low);
        if len > rest.len() {
            return Err(Malformed);
        }
        let (data, next) = rest.split_at(len);
        match *kind {
            PAYMENT_HASH => set_once(&mut fields.payment_hash, to_array(data)?)?,
            DESCRIPTION_HASH => set_once(&mut fields.description_hash, to_array(data)?)?,
            NODE_KEY => set_once(&mut fields.node_key, to_array(data)?)?,
            EXPIRY => set_once(&mut fields.expiry, to_number(data)?)?,
            // Routes, features and the rest do not concern the contract.
            _ => {}
        }
        words = next;
    }
    if words.is_empty() {
        Ok(fields)
    } else {
        Err(Malformed)
    }
}

fn set_once<T>(slot: &mut Option<T>, value: T) -> Result<(), ParseError> {
    match slot.replace(value) {
        None => Ok(()),
        Some(_) => Err(Malformed),
    }
}

/// The part before the data: `ln`, the network, then an optional amount.
fn read_amount(prefix: &[u8]) -> Result<Option<u64>, ParseError> {
    let rest = prefix.strip_prefix(b"ln").ok_or(Malformed)?;
    let amount = NETWORKS.iter().find_map(|n| rest.strip_prefix(*n)).ok_or(Malformed)?;
    let Some(last) = amount.last() else {
        return Ok(None);
    };

    // One bitcoin is 10^11 msat. A trailing letter scales it down.
    let (digits, msat_per_unit, divisor): (&[u8], u128, u128) = match last {
        b'm' => (&amount[..amount.len() - 1], 100_000_000, 1),
        b'u' => (&amount[..amount.len() - 1], 100_000, 1),
        b'n' => (&amount[..amount.len() - 1], 100, 1),
        b'p' => (&amount[..amount.len() - 1], 1, 10),
        _ => (amount, 100_000_000_000, 1),
    };
    // Twenty digits is past any real amount and still far from overflowing.
    if digits.is_empty() || digits.len() > 20 || !digits.iter().all(u8::is_ascii_digit) {
        return Err(Malformed);
    }
    let units = digits.iter().fold(0u128, |n, d| n * 10 + u128::from(d - b'0'));
    let scaled = units * msat_per_unit;
    if scaled == 0 || scaled % divisor != 0 {
        return Err(Malformed);
    }
    u64::try_from(scaled / divisor).map(Some).map_err(|_| Malformed)
}

/// Invoices are all lowercase, or all uppercase inside QR codes. Never mixed.
fn lowercase(invoice: &[u8]) -> Result<Vec<u8>, ParseError> {
    let mixed = invoice.iter().any(u8::is_ascii_uppercase) && invoice.iter().any(u8::is_ascii_lowercase);
    if mixed || invoice.len() > MAX_LENGTH || !invoice.iter().all(u8::is_ascii_graphic) {
        return Err(Malformed);
    }
    Ok(invoice.to_ascii_lowercase())
}

fn to_words(data: &[u8]) -> Result<Vec<u8>, ParseError> {
    data.iter()
        .map(|c| CHARSET.iter().position(|x| x == c).map(|i| i as u8).ok_or(Malformed))
        .collect()
}

/// Bech32 checksum over the prefix and the data. Valid when it comes to 1.
fn checksum(prefix: &[u8], words: &[u8]) -> u32 {
    const GENERATOR: [u32; 5] = [0x3b6a_57b2, 0x2650_8e6d, 0x1ea1_19fa, 0x3d42_33dd, 0x2a14_62b3];
    let high = prefix.iter().map(|b| b >> 5);
    let low = prefix.iter().map(|b| b & 31);
    let values = high.chain(core::iter::once(0)).chain(low).chain(words.iter().copied());
    values.fold(1u32, |sum, value| {
        let top = sum >> 25;
        let next = ((sum & 0x1ff_ffff) << 5) ^ u32::from(value);
        GENERATOR.iter().enumerate().fold(next, |n, (i, g)| if (top >> i) & 1 == 1 { n ^ g } else { n })
    })
}

/// Pack 5-bit words into bytes. Returns the leftover bits and how many.
fn pack(words: &[u8]) -> (Vec<u8>, u8, u32) {
    let mut out = Vec::with_capacity(words.len() * 5 / 8 + 1);
    let (mut acc, mut bits) = (0u32, 0u32);
    for &word in words {
        acc = (acc << 5) | u32::from(word);
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    (out, acc as u8, bits)
}

/// For field data, where leftover bits must be zero.
fn to_bytes(words: &[u8]) -> Result<Vec<u8>, ParseError> {
    match pack(words) {
        (bytes, 0, _) => Ok(bytes),
        _ => Err(Malformed),
    }
}

/// For the signed message, which is padded with zero bits to a whole byte.
fn to_bytes_padded(words: &[u8]) -> Vec<u8> {
    let (mut bytes, leftover, bits) = pack(words);
    if bits > 0 {
        bytes.push(leftover << (8 - bits));
    }
    bytes
}

fn to_array<const N: usize>(words: &[u8]) -> Result<[u8; N], ParseError> {
    to_bytes(words)?.try_into().map_err(|_| Malformed)
}

fn to_number(words: &[u8]) -> Result<u64, ParseError> {
    if words.len() > 12 {
        return Err(Malformed);
    }
    Ok(words.iter().fold(0, |n, &w| (n << 5) | u64::from(w)))
}
