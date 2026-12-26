//! Reading Lightning invoices.

use super::*;
use crate::bolt11::{self, ParseError};
use crate::Error;

#[test]
fn reads_what_a_real_invoice_says() {
    let w = World::new();
    let signer = node(3);
    let info = w.skyjar.parse_invoice(&w.bytes(Invoice::for_secret([9; 32]).sign(&signer)));
    assert_eq!(info.payment_hash.to_array(), hash_of(&[9; 32]));
    assert_eq!(info.msat, 50_000);
    assert_eq!(info.node_pubkey.to_array(), signer.key.serialize());
    assert_eq!((info.timestamp, info.expiry), (START, 3600));
    assert_eq!(info.description_hash, None);
}

#[test]
fn reads_invoices_from_every_bitcoin_network() {
    let w = World::new();
    let networks = [
        (Currency::Bitcoin, "lnbc"),
        (Currency::BitcoinTestnet, "lntb"),
        (Currency::Signet, "lntbs"),
        (Currency::Regtest, "lnbcrt"),
        (Currency::Simnet, "lnsb"),
    ];
    for (network, prefix) in networks {
        let text = Invoice { network, ..Invoice::for_secret([4; 32]) }.sign(&node(3));
        assert!(text.starts_with(prefix), "{text}");
        assert_eq!(w.skyjar.parse_invoice(&w.bytes(text)).msat, 50_000);
    }
}

#[test]
fn reads_amounts_at_every_scale() {
    for msat in [100, 1_000, 21_000, 123_456_700, 100_000_000, 2_500_000_000, 100_000_000_000, 700_000_000_001] {
        let text = Invoice { msat: Some(msat), ..Invoice::for_secret([4; 32]) }.sign(&node(3));
        assert_eq!(bolt11::parse(text.as_bytes()).unwrap().msat, Some(msat), "{text}");
    }
    let open = Invoice { msat: None, ..Invoice::for_secret([4; 32]) }.sign(&node(3));
    assert_eq!(bolt11::parse(open.as_bytes()).unwrap().msat, None);
}

#[test]
fn reads_the_uppercase_form_used_in_qr_codes_but_not_a_mix() {
    let text = Invoice::for_secret([4; 32]).sign(&node(3));
    let upper = text.to_uppercase();
    assert_eq!(bolt11::parse(upper.as_bytes()), bolt11::parse(text.as_bytes()));
    let mixed = std::format!("{}{}", &upper[..20], &text[20..]);
    assert_eq!(bolt11::parse(mixed.as_bytes()), Err(ParseError::Malformed));
}

#[test]
fn refuses_a_changed_or_cut_invoice() {
    let w = World::new();
    let text = Invoice::for_secret([5; 32]).sign(&node(4));
    let mut changed = text.clone().into_bytes();
    let middle = changed.len() / 2;
    changed[middle] = if changed[middle] == b'q' { b'p' } else { b'q' };
    assert_eq!(w.skyjar.try_parse_invoice(&w.bytes(&changed)), Err(Ok(Error::InvoiceBadChecksum)));
    assert!(w.skyjar.try_parse_invoice(&w.bytes(&text[..text.len() / 2])).is_err());
    assert_eq!(w.skyjar.try_parse_invoice(&w.bytes("")), Err(Ok(Error::InvoiceMalformed)));
}

#[test]
fn refuses_an_invoice_that_names_a_different_signer() {
    let w = World::new();
    let text = Invoice { claimed_key: Some(node(10).key), ..Invoice::for_secret([6; 32]) }.sign(&node(9));
    assert_eq!(w.skyjar.try_parse_invoice(&w.bytes(text)), Err(Ok(Error::InvoiceBadSignature)));
}

/// Two payment hashes in one invoice could make the Lightning node pay one
/// while the contract waits for the other.
#[test]
fn refuses_an_invoice_that_can_be_read_two_ways() {
    let text = Invoice::for_secret([5; 32]).sign(&node(4));
    let split = text.rfind('1').unwrap();
    let (prefix, data) = (&text[..split], &text[split + 1..]);
    let (timestamp, rest) = data[..data.len() - 6].split_at(7);
    // Field "p", 52 words long, holding a different hash.
    let extra = std::format!("pp5{}", "q".repeat(52));
    let body = std::format!("{timestamp}{extra}{rest}");
    let forged = std::format!("{prefix}1{body}{}", bech32_checksum(prefix, &body));
    assert_eq!(bolt11::parse(forged.as_bytes()), Err(ParseError::Malformed));

    // The same surgery without the extra field still parses, so it is the
    // repeated hash that was refused.
    let body = std::format!("{timestamp}{rest}");
    let rebuilt = std::format!("{prefix}1{body}{}", bech32_checksum(prefix, &body));
    assert_eq!(rebuilt, text);
}

/// Bech32 checksum, written separately from the one under test.
fn bech32_checksum(prefix: &str, data: &str) -> String {
    const CHARSET: &str = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
    let mut values: std::vec::Vec<u32> = prefix.bytes().map(|b| u32::from(b >> 5)).collect();
    values.push(0);
    values.extend(prefix.bytes().map(|b| u32::from(b & 31)));
    values.extend(data.chars().map(|c| CHARSET.find(c).unwrap() as u32));
    values.extend([0; 6]);
    let mut sum: u32 = 1;
    for value in values {
        let top = sum >> 25;
        sum = ((sum & 0x1ff_ffff) << 5) ^ value;
        for (i, g) in [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3].iter().enumerate() {
            if (top >> i) & 1 == 1 {
                sum ^= g;
            }
        }
    }
    sum ^= 1;
    (0..6).map(|i| CHARSET.as_bytes()[((sum >> (5 * (5 - i))) & 31) as usize] as char).collect()
}
