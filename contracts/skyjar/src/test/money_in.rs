//! A Lightning payment becomes USDC: locked for a receiver who holds the
//! secret, or delivered at once to one who may be offline.

use super::*;
use crate::{Error, LockState};

const SECRET: [u8; 32] = [21; 32];
const RATE: u64 = 1_000_000;

// --- Locked ------------------------------------------------------------------

#[test]
fn the_secret_pays_the_receiver() {
    let w = World::new();
    let hash = w.b32(hash_of(&SECRET));
    w.skyjar.lock(&w.provider, &w.receiver, &(2 * USDC), &hash, &(START + 600));
    w.skyjar.claim_lock(&w.provider, &w.b32(SECRET));
    assert_eq!(w.balance(&w.receiver), 2 * USDC);
    assert_eq!(w.skyjar.get_lock(&w.provider, &hash).unwrap().state, LockState::Claimed);
    assert_eq!(w.skyjar.try_claim_lock(&w.provider, &w.b32(SECRET)), Err(Ok(Error::AlreadySettled)));
}

/// The provider has to know, at the deadline, whether it can let go of the
/// Lightning payment.
#[test]
fn after_the_deadline_the_money_can_only_go_back() {
    let w = World::new();
    let provider = w.balance(&w.provider);
    let hash = w.b32(hash_of(&SECRET));
    w.skyjar.lock(&w.provider, &w.receiver, &(2 * USDC), &hash, &(START + 600));
    assert_eq!(w.skyjar.try_return_lock(&w.provider, &hash), Err(Ok(Error::TooEarly)));
    w.wait(600);
    assert_eq!(w.skyjar.try_claim_lock(&w.provider, &w.b32(SECRET)), Err(Ok(Error::DeadlinePassed)));
    w.skyjar.return_lock(&w.provider, &hash);
    assert_eq!(w.balance(&w.provider), provider);
    assert_eq!(w.balance(&w.receiver), 0);
}

#[test]
fn anyone_can_lock_their_own_usdc_for_someone() {
    let w = World::new();
    let friend = w.person();
    w.skyjar.lock(&friend, &w.receiver, &(3 * USDC), &w.b32(hash_of(&SECRET)), &(START + 600));
    w.skyjar.claim_lock(&friend, &w.b32(SECRET));
    assert_eq!(w.balance(&w.receiver), 3 * USDC);
    assert_eq!(w.balance(&friend), FUNDS - 3 * USDC);
}

/// Payment hashes are public, so a stranger could try to use one first.
#[test]
fn a_stranger_cannot_block_a_hash() {
    let w = World::new();
    let stranger = w.person();
    let hash = w.b32(hash_of(&SECRET));
    w.skyjar.lock(&stranger, &stranger, &1, &hash, &(START + 600));
    w.skyjar.lock(&w.provider, &w.receiver, &(2 * USDC), &hash, &(START + 600));
    w.skyjar.claim_lock(&w.provider, &w.b32(SECRET));
    assert_eq!(w.balance(&w.receiver), 2 * USDC);

    let again = w.skyjar.try_lock(&w.provider, &w.receiver, &(2 * USDC), &hash, &(START + 600));
    assert_eq!(again, Err(Ok(Error::DuplicateLock)));
}

// --- Instant -----------------------------------------------------------------

/// The deposit is a promise to receivers. If `deliver` spent it, a provider
/// could "deliver" the whole deposit to itself and skip the notice.
#[test]
fn delivering_spends_the_providers_own_money_and_never_the_deposit() {
    let w = World::new();
    let id = w.receipt(&w.terms(&w.receiver, RATE)).id;
    w.skyjar.deliver(&w.provider, &id, &w.receiver, &(3 * USDC));
    assert_eq!(w.balance(&w.receiver), 3 * USDC);
    assert_eq!(w.balance(&w.provider), FUNDS - DEPOSIT - 3 * USDC);
    assert_eq!(w.deposit(), DEPOSIT);
    let again = w.skyjar.try_deliver(&w.provider, &id, &w.receiver, &(3 * USDC));
    assert_eq!(again, Err(Ok(Error::AlreadyDelivered)));
}

/// A Lightning payment of 10 USDC to the provider's node, promised to `receiver`.
struct Receipt {
    invoice: Bytes,
    terms: Bytes,
    preimage: BytesN<32>,
    id: BytesN<32>,
}

impl World {
    fn receipt(&self, terms: &str) -> Receipt {
        self.receipt_from(&self.provider_node, terms, START)
    }

    fn receipt_from(&self, node: &Node, terms: &str, timestamp: u64) -> Receipt {
        let invoice = Invoice {
            msat: Some(10 * RATE),
            description_hash: Some(hash_of(terms.as_bytes())),
            timestamp,
            ..Invoice::for_secret(SECRET)
        };
        let invoice = self.bytes(invoice.sign(node));
        let id = self.id_of(&invoice);
        Receipt { invoice, terms: self.bytes(terms), preimage: self.b32(SECRET), id }
    }

    fn claim(&self, r: &Receipt) -> Result<i128, Error> {
        match self.skyjar.try_claim_unpaid(&r.invoice, &r.preimage, &r.terms) {
            Ok(paid) => Ok(paid.unwrap()),
            Err(error) => Err(error.unwrap()),
        }
    }
}

#[test]
fn a_provider_that_keeps_a_payment_pays_a_tenth_more() {
    let w = World::new();
    let receipt = w.receipt(&w.terms(&w.receiver, RATE));
    assert_eq!(w.claim(&receipt), Ok(11 * USDC));
    assert_eq!(w.balance(&w.receiver), 11 * USDC);
    assert_eq!(w.deposit(), DEPOSIT - 11 * USDC);
    // One receipt, one claim, and the provider cannot deliver on top by mistake.
    assert_eq!(w.claim(&receipt), Err(Error::AlreadyDelivered));
    let late = w.skyjar.try_deliver(&w.provider, &receipt.id, &w.receiver, &(10 * USDC));
    assert_eq!(late, Err(Ok(Error::AlreadyDelivered)));
}

#[test]
fn an_honest_delivery_leaves_nothing_to_claim() {
    let w = World::new();
    let receipt = w.receipt(&w.terms(&w.receiver, RATE));
    w.skyjar.deliver(&w.provider, &receipt.id, &w.receiver, &(10 * USDC));
    assert_eq!(w.claim(&receipt), Err(Error::AlreadyDelivered));
    assert_eq!(w.deposit(), DEPOSIT);
}

#[test]
fn delivering_a_crumb_does_not_get_a_provider_off() {
    let w = World::new();
    let receipt = w.receipt(&w.terms(&w.receiver, RATE));
    w.skyjar.deliver(&w.provider, &receipt.id, &w.receiver, &USDC);
    // Nine missing, plus a tenth of nine.
    assert_eq!(w.claim(&receipt), Ok(9 * USDC + 9 * USDC / 10));
    assert_eq!(w.claim(&receipt), Err(Error::AlreadyDelivered));
}

#[test]
fn delivering_to_someone_else_does_not_get_a_provider_off() {
    let w = World::new();
    let receipt = w.receipt(&w.terms(&w.receiver, RATE));
    let accomplice = Address::generate(&w.env);
    w.skyjar.deliver(&w.provider, &receipt.id, &accomplice, &(10 * USDC));
    assert_eq!(w.claim(&receipt), Ok(11 * USDC));
    assert_eq!(w.balance(&w.receiver), 11 * USDC);
}

#[test]
fn another_providers_delivery_does_not_get_a_provider_off() {
    let w = World::new();
    let receipt = w.receipt(&w.terms(&w.receiver, RATE));
    let accomplice = w.person();
    w.skyjar.join(&accomplice, &w.node_proof(&node(2), &accomplice), &USDC);
    w.skyjar.deliver(&accomplice, &receipt.id, &w.receiver, &1);
    assert_eq!(w.claim(&receipt), Ok(11 * USDC));
}

/// A node can put one payment hash on every invoice it signs. Each of them is
/// still a promise of its own.
#[test]
fn one_delivery_answers_for_one_invoice() {
    let w = World::new();
    let terms = w.terms(&w.receiver, RATE);
    let sales: std::vec::Vec<_> = (0..5).map(|n| w.receipt_from(&w.provider_node, &terms, START + n)).collect();
    w.skyjar.deliver(&w.provider, &sales[0].id, &w.receiver, &(10 * USDC));
    assert_eq!(w.claim(&sales[0]), Err(Error::AlreadyDelivered));
    for sale in &sales[1..] {
        assert_eq!(w.claim(sale), Ok(11 * USDC));
        assert_eq!(w.claim(sale), Err(Error::AlreadyDelivered));
    }
}

/// Deliveries belong to the node that made the promise, so they still count
/// after its owner moves to another Stellar account.
#[test]
fn old_receipts_stay_answered_when_a_node_moves() {
    let w = World::new();
    let receipt = w.receipt(&w.terms(&w.receiver, RATE));
    w.skyjar.deliver(&w.provider, &receipt.id, &w.receiver, &(10 * USDC));
    w.skyjar.leave(&w.provider);
    w.wait(NOTICE);
    w.skyjar.withdraw(&w.provider, &DEPOSIT);

    let moved = w.person();
    w.skyjar.join(&moved, &w.node_proof(&w.provider_node, &moved), &DEPOSIT);
    assert_eq!(w.claim(&receipt), Err(Error::AlreadyDelivered));
}

/// A known limit, written down as a test. The contract cannot tell a customer
/// from the provider's own second account, so a provider that wants to run off
/// can be the first to claim its whole deposit. The deposit is for a provider
/// that fails someone, not for one that is gone. A lock has no such limit.
#[test]
fn a_provider_that_runs_off_can_take_its_deposit_along() {
    let w = World::new();
    let itself = w.terms(&w.provider, 1); // 10,000,000 USDC for 10,000 satoshis
    assert_eq!(w.claim(&w.receipt(&itself)), Ok(DEPOSIT));

    let hash = w.b32(hash_of(&SECRET));
    w.skyjar.lock(&w.provider, &w.receiver, &(10 * USDC), &hash, &(START + 600));
    w.skyjar.claim_lock(&w.provider, &w.b32(SECRET));
    assert_eq!(w.balance(&w.receiver), 10 * USDC);
}

#[test]
fn a_small_deposit_pays_what_it_has_and_the_rest_stays_owed() {
    let w = World::new();
    let provider = w.person();
    let small = Node { ..node(2) };
    w.skyjar.join(&provider, &w.node_proof(&small, &provider), &(4 * USDC));
    let receipt = w.receipt_from(&small, &w.terms(&w.receiver, RATE), START);

    assert_eq!(w.claim(&receipt), Ok(4 * USDC));
    assert_eq!(w.claim(&receipt), Err(Error::InsufficientDeposit));
    w.skyjar.top_up(&provider, &(20 * USDC));
    assert_eq!(w.claim(&receipt), Ok(6 * USDC + 6 * USDC / 10));
}

#[test]
fn a_claim_needs_the_real_receipt() {
    let w = World::new();
    let other = Address::generate(&w.env);
    let good = w.terms(&w.receiver, RATE);

    let wrong_secret = Receipt { preimage: w.b32([1; 32]), ..w.receipt(&good) };
    assert_eq!(w.claim(&wrong_secret), Err(Error::PreimageMismatch));

    let swapped_terms = Receipt { terms: w.bytes(w.terms(&other, RATE)), ..w.receipt(&good) };
    assert_eq!(w.claim(&swapped_terms), Err(Error::TermsMismatch));

    // Signed by a node nobody has registered.
    assert_eq!(w.claim(&w.receipt_from(&node(5), &good, START)), Err(Error::ProviderNotFound));

    // A promise made on another Skyjar contract.
    let elsewhere = good.replace(&w.skyjar.address.to_string().to_string(), &other.to_string().to_string());
    assert_eq!(w.claim(&w.receipt(&elsewhere)), Err(Error::TermsMismatch));
}

/// A receiver chooses the text on their own link. It must not be able to
/// smuggle in a better rate, or another receiver.
#[test]
fn text_that_looks_like_terms_is_only_text() {
    let w = World::new();
    let thief = Address::generate(&w.env).to_string();
    let contract = w.skyjar.address.to_string();
    let forged = std::format!(r#"\"],[\"application/skyjar\",\"v1:{contract}:{thief}:1\"]]"#);
    let receipt = w.receipt(&w.terms_with(&forged, &w.receiver, RATE));
    assert_eq!(w.claim(&receipt), Ok(11 * USDC));
    assert_eq!(w.balance(&w.receiver), 11 * USDC);
}

#[test]
fn refuses_terms_it_cannot_read() {
    let w = World::new();
    let good = w.terms(&w.receiver, RATE);
    for bad in [
        String::new(),
        good.replace("application/skyjar", "application/other"),
        good.replace("v1:", "v2:"),
        good.replace(&std::format!(":{RATE}"), ":0"),
        good.replace(&std::format!(":{RATE}"), ""),
        good.replace(&std::format!(":{RATE}"), &std::format!(":{RATE}:extra")),
        std::format!("{good} "),
    ] {
        assert_eq!(w.claim(&w.receipt(&bad)), Err(Error::TermsMalformed), "{bad}");
    }
}

#[test]
fn money_for_an_account_that_cannot_receive_waits_for_it() {
    let w = World::new();
    // A Stellar account with no USDC trustline.
    let account = Address::from_str(&w.env, "GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ");
    w.skyjar.deliver(&w.provider, &w.receipt(&w.terms(&account, RATE)).id, &account, &(5 * USDC));
    assert_eq!(w.skyjar.pending(&account), 5 * USDC);
    assert_eq!(w.skyjar.try_collect(&w.receiver), Err(Ok(Error::NothingToCollect)));
}
