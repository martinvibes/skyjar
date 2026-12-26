//! BOLT11 invoice parser.
//!
//! Pure, allocation-light and host-free: it decodes the bech32 string, checks
//! the checksum, reads the HRP amount and the tagged fields, extracts the
//! 65-byte recoverable signature and returns the exact digest that was signed.
//! Recovering the node pubkey is done by the caller through the Soroban host
//! (`secp256k1_recover`), so the same code is exercised in native tests.

use alloc::vec::Vec;


const CHARSET: &[u8; 32] = b"qpzry9x8gf2tvdw0s3jn54khce6mua7l";

pub const SIG_WORDS: usize = 104;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RawInvoice {
    /// Lowercase human-readable part, e.g. `lnbc2500u`.
    pub hrp: Vec<u8>,
    /// 5-bit words covered by the signature (everything before the `p` field).
    pub signed_words: Vec<u8>,
    /// The exact byte string the invoice signature signs:
    /// `hrp || words_to_bytes(signed_words)`. Hash it with sha256 to get the
    /// digest handed to `secp256k1_recover`.
    pub message: Vec<u8>,
    /// Compact signature (64 bytes) + recovery id (1 byte, 0..=3).
    pub signature: [u8; 65],
    pub payment_hash: [u8; 32],
    /// Amount in millisatoshis, or `None` when the invoice carries no amount.
    pub msat: Option<u64>,
    /// Creation timestamp (seconds).
    pub timestamp: u64,
    /// Expiry in seconds after `timestamp`.
    pub expiry: u64,
    pub description_hash: Option<[u8; 32]>,
    /// Payee node key from the `n` field, if the invoice includes one.
    pub node_pubkey: Option<[u8; 33]>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ParseError {
    Malformed,
    BadChecksum,
    NoAmount,
}

fn charset_value(c: u8) -> Option<u8> {
    CHARSET.iter().position(|&x| x == c).map(|i| i as u8)
}

fn polymod(values: &[u8]) -> u32 {
    const GEN: [u32; 5] = [0x3b6a_57b2, 0x2650_8e6d, 0x1ea1_19fa, 0x3d42_33dd, 0x2a14_62b3];
    let mut chk: u32 = 1;
    for &v in values {
        let top = chk >> 25;
        chk = ((chk & 0x1ff_ffff) << 5) ^ (v as u32);
        for (i, g) in GEN.iter().enumerate() {
            if (top >> i) & 1 == 1 {
                chk ^= g;
            }
        }
    }
    chk
}

/// Convert 5-bit words into bytes, big-endian, dropping the trailing zero
/// padding bits. Fails if padding bits are not zero.
fn words_to_bytes(words: &[u8]) -> Result<Vec<u8>, ParseError> {
    let mut out = Vec::with_capacity(words.len() * 5 / 8);
    let mut acc: u32 = 0;
    let mut bits: u32 = 0;
    for &w in words {
        if w > 31 {
            return Err(ParseError::Malformed);
        }
        acc = (acc << 5) | (w as u32);
        bits += 5;
        while bits >= 8 {
            bits -= 8;
            out.push(((acc >> bits) & 0xff) as u8);
        }
    }
    if bits > 0 && (acc & ((1 << bits) - 1)) != 0 {
        return Err(ParseError::Malformed);
    }
    Ok(out)
}


/// Like `words_to_bytes` but drops any trailing bits instead of requiring
/// them to be zero. Used for the padded signing message.
fn words_to_bytes_lenient(words: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(words.len() * 5 / 8);
    let mut acc: u32 = 0;
    let mut bits: u32 = 0;
    for &w in words {
        acc = (acc << 5) | ((w & 31) as u32);
        bits += 5;
        while bits >= 8 {
            bits -= 8;
            out.push(((acc >> bits) & 0xff) as u8);
        }
    }
    out
}

fn words_to_u64(words: &[u8]) -> Result<u64, ParseError> {
    if words.len() > 12 {
        return Err(ParseError::Malformed);
    }
    let mut v: u64 = 0;
    for &w in words {
        if w > 31 {
            return Err(ParseError::Malformed);
        }
        v = (v << 5) | (w as u64);
    }
    Ok(v)
}

fn parse_hrp_amount(hrp: &[u8]) -> Result<(Option<u64>, usize), ParseError> {
    // "ln" + network prefix + optional amount + optional multiplier.
    if hrp.len() < 4 || &hrp[0..2] != b"ln" {
        return Err(ParseError::Malformed);
    }
    let mut i = 2;
    let net_len = if hrp[i..].starts_with(b"bcrt") {
        4
    } else if hrp[i..].starts_with(b"bc") {
        2
    } else if hrp[i..].starts_with(b"tb") {
        2
    } else if hrp[i..].starts_with(b"sb") {
        2
    } else {
        return Err(ParseError::Malformed);
    };
    i += net_len;
    if i == hrp.len() {
        return Ok((None, i));
    }

    let digits_start = i;
    while i < hrp.len() && hrp[i].is_ascii_digit() {
        i += 1;
    }
    if i == digits_start {
        return Err(ParseError::Malformed);
    }
    let mutiplier = if i < hrp.len() { hrp[i] } else { 0 };
    let digits = &hrp[digits_start..i];

    // 10^11 msat per BTC, scaled by the multiplier.
    // 1 BTC = 10^11 msat; scale by the SI prefix in the HRP.
    let (scale_num, scale_den): (u128, u128) = match mutiplier {
        0 => (100_000_000_000, 1),
        b'm' => (100_000_000, 1),
        b'u' => (100_000, 1),
        b'n' => (100, 1),
        b'p' => (1, 10),
        _ => return Err(ParseError::Malformed),
    };
    if mutiplier != 0 {
        i += 1;
    }
    if i != hrp.len() {
        return Err(ParseError::Malformed);
    }

    let mut value: u128 = 0;
    for &d in digits {
        value = value
            .checked_mul(10)
            .and_then(|v| v.checked_add((d - b'0') as u128))
            .ok_or(ParseError::Malformed)?;
        if value > u64::MAX as u128 {
            return Err(ParseError::Malformed);
        }
    }
    let scaled = value.checked_mul(scale_num).ok_or(ParseError::Malformed)?;
    if scaled % scale_den != 0 {
        return Err(ParseError::Malformed);
    }
    let msat = scaled / scale_den;
    if msat == 0 || msat > u64::MAX as u128 {
        return Err(ParseError::Malformed);
    }
    Ok((Some(msat as u64), i))
}

/// Parse a BOLT11 invoice. Returns the parsed fields and the digest to verify.
pub fn parse(invoice: &[u8]) -> Result<RawInvoice, ParseError> {
    if invoice.is_empty() || invoice.len() > 7089 {
        return Err(ParseError::Malformed);
    }
    // Must be all lowercase or all uppercase; normalise to lowercase.
    let mut lower = Vec::with_capacity(invoice.len());
    let mut has_upper = false;
    let mut has_lower = false;
    for &b in invoice {
        if b.is_ascii_uppercase() {
            has_upper = true;
            lower.push(b.to_ascii_lowercase());
        } else if b.is_ascii_lowercase() {
            has_lower = true;
            lower.push(b);
        } else {
            lower.push(b);
        }
    }
    if has_upper && has_lower {
        return Err(ParseError::Malformed);
    }

    // Bech32 separator is the last '1'.
    let sep = lower
        .iter()
        .rposition(|&b| b == b'1')
        .ok_or(ParseError::Malformed)?;
    if sep == 0 || sep + 7 > lower.len() {
        return Err(ParseError::Malformed);
    }
    let hrp = &lower[..sep];
    for &b in hrp {
        if b < 33 || b > 126 {
            return Err(ParseError::Malformed);
        }
    }
    let data_str = &lower[sep + 1..];
    let mut data = Vec::with_capacity(data_str.len());
    for &b in data_str {
        data.push(charset_value(b).ok_or(ParseError::Malformed)?);
    }

    // Checksum: bech32 constant 1.
    let mut check_input = Vec::with_capacity(hrp.len() * 2 + 1 + data.len());
    for &b in hrp {
        check_input.push(b >> 5);
    }
    check_input.push(0);
    for &b in hrp {
        check_input.push(b & 31);
    }
    check_input.extend_from_slice(&data);
    if polymod(&check_input) != 1 {
        return Err(ParseError::BadChecksum);
    }

    // Drop the 6 checksum words. The last 104 words of what remains are the
    // signature (no tag header); everything before them is timestamp + fields.
    let all = &data[..data.len() - 6];
    if all.len() < 7 + SIG_WORDS {
        return Err(ParseError::Malformed);
    }
    let sig_at = all.len() - SIG_WORDS;
    let words = &all[..sig_at];

    // Timestamp: first 7 words (35 bits).
    let timestamp = words_to_u64(&words[..7])?;

    // Walk the tagged fields.
    let mut payment_hash: Option<[u8; 32]> = None;
    let mut description_hash: Option<[u8; 32]> = None;
    let mut node_pubkey: Option<[u8; 33]> = None;
    let mut expiry: u64 = 3600;
    let mut i = 7;
    while i < words.len() {
        if i + 3 > words.len() {
            return Err(ParseError::Malformed);
        }
        let ty = words[i];
        let len = (words[i + 1] as usize) * 32 + (words[i + 2] as usize);
        let body_start = i + 3;
        let body_end = body_start.checked_add(len).ok_or(ParseError::Malformed)?;
        if body_end > words.len() {
            return Err(ParseError::Malformed);
        }
        let body = &words[body_start..body_end];
        match ty {
            1 => {
                // p: payment hash (32 bytes)
                let b = words_to_bytes(body)?;
                if b.len() != 32 {
                    return Err(ParseError::Malformed);
                }
                let mut k = [0u8; 32];
                k.copy_from_slice(&b);
                payment_hash = Some(k);
            }
            19 => {
                // n: payee node pubkey (33 bytes)
                let b = words_to_bytes(body)?;
                if b.len() != 33 {
                    return Err(ParseError::Malformed);
                }
                let mut k = [0u8; 33];
                k.copy_from_slice(&b);
                node_pubkey = Some(k);
            }
            23 => {
                // h: description hash (32 bytes)
                let b = words_to_bytes(body)?;
                if b.len() != 32 {
                    return Err(ParseError::Malformed);
                }
                let mut k = [0u8; 32];
                k.copy_from_slice(&b);
                description_hash = Some(k);
            }
            6 => {
                // x: expiry
                expiry = words_to_u64(body)?;
            }
            _ => {
                // Other tags (d, r, c, f, 9, s, ...) are not needed here.
            }
        }
        i = body_end;
    }
    if i != words.len() {
        return Err(ParseError::Malformed);
    }

    let payment_hash = payment_hash.ok_or(ParseError::Malformed)?;
    let signed_words = words.to_vec();

    // Signature: 104 words -> 65 bytes.
    let sig_bytes = words_to_bytes(&all[sig_at..])?;
    if sig_bytes.len() != 65 {
        return Err(ParseError::Malformed);
    }
    let mut signature = [0u8; 65];
    signature.copy_from_slice(&sig_bytes);
    if signature[64] > 3 {
        return Err(ParseError::Malformed);
    }

    // Digest = sha256(hrp || words_to_bytes(signed_words)).
    // BOLT11 pads the data part with zero words before hashing: one zero word,
    // plus a second when the overhang is under 3 bits. Any bits left over
    // after the last full byte are dropped.
    let mut padded = signed_words.clone();
    let overhang = (padded.len() * 5) % 8;
    if overhang > 0 {
        padded.push(0);
        if overhang < 3 {
            padded.push(0);
        }
    }
    let signed_bytes = words_to_bytes_lenient(&padded);
    let mut msg = Vec::with_capacity(hrp.len() + signed_bytes.len());
    msg.extend_from_slice(hrp);
    msg.extend_from_slice(&signed_bytes);
    let (msat, _) = parse_hrp_amount(hrp)?;

    Ok(RawInvoice {
        hrp: hrp.to_vec(),
        signed_words,
        message: msg,
        signature,
        payment_hash,
        msat,
        timestamp,
        expiry,
        description_hash,
        node_pubkey,
    })
}
