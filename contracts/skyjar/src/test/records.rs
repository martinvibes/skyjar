//! How long the contract remembers.

use super::*;
use crate::storage::Key;
use soroban_sdk::testutils::storage::Persistent as _;

const DAY: u32 = 17_280;

/// A new record lives for months on Stellar anyway. What counts is that one that
/// changes late in that life gets a full month again.
#[test]
fn a_record_stays_for_a_month_after_it_changed() {
    let w = World::new();
    w.env.ledger().with_mut(|ledger| {
        ledger.sequence_number = 1_000_000;
        ledger.min_persistent_entry_ttl = 120 * DAY;
        ledger.max_entry_ttl = 180 * DAY;
    });
    let invoice = w.bytes(Invoice::for_secret([11; 32]).sign(&node(7)));
    let hash = w.skyjar.pay(&w.payer, &w.provider, &USDC, &1, &invoice, &(START + 3600));
    let days_left = || {
        let key = Key::Payment(w.provider.clone(), hash.clone());
        w.env.as_contract(&w.skyjar.address, || w.env.storage().persistent().get_ttl(&key)) / DAY
    };

    w.env.ledger().with_mut(|ledger| ledger.sequence_number += 105 * DAY);
    w.wait(3600);
    assert_eq!(days_left(), 14);
    w.skyjar.refund_payment(&w.provider, &hash);
    assert_eq!(days_left(), 30);
}
