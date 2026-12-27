//! Hundreds of random calls, most of them hostile or badly timed. After every
//! one, the contract must hold exactly what its records say it owes.

use super::*;
use crate::{EscrowState, LockState};

const HASHES: u64 = 18;
const STEPS: u32 = 450;

/// Small and repeatable, so a failure can be replayed.
struct Dice(u64);

impl Dice {
    fn roll(&mut self, sides: u64) -> u64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        (self.0 >> 33) % sides
    }
}

/// One Lightning payment, with everything needed to act on it.
struct Card {
    preimage: BytesN<32>,
    hash: BytesN<32>,
    id: BytesN<32>,
    invoice: Bytes,
    terms: Bytes,
}

fn deal(w: &World, n: u64) -> Card {
    let secret = [n as u8 + 1; 32];
    let terms = w.terms(&w.receiver, 25_000);
    let invoice =
        Invoice { description_hash: Some(hash_of(terms.as_bytes())), expiry: 1_000_000, ..Invoice::for_secret(secret) };
    let invoice = w.bytes(invoice.sign(&w.provider_node));
    let (preimage, hash) = (w.b32(secret), w.b32(hash_of(&secret)));
    Card { preimage, hash, id: w.id_of(&invoice), invoice, terms: w.bytes(terms) }
}

fn owed(w: &World, cards: &[Card]) -> i128 {
    let deposit = w.skyjar.get_provider(&w.provider).map_or(0, |p| p.deposit);
    let waiting: i128 = [&w.payer, &w.provider, &w.receiver].map(|who| w.skyjar.pending(who)).iter().sum();
    let mut total = deposit + waiting;
    for (id, card) in cards.iter().enumerate() {
        if let Some(p) = w.skyjar.get_payment(&w.provider, &card.hash).filter(|p| p.state == EscrowState::Open) {
            total += p.amount + p.bond;
        }
        if let Some(o) = w.skyjar.get_order(&w.provider, &(id as u64)).filter(|o| o.state == EscrowState::Open) {
            total += o.amount + o.bond;
        }
        for funder in [&w.provider, &w.payer] {
            if let Some(l) = w.skyjar.get_lock(funder, &card.hash).filter(|l| l.state == LockState::Open) {
                total += l.amount;
            }
        }
    }
    total
}

#[test]
fn the_books_balance_after_hundreds_of_random_calls() {
    let w = World::new();
    w.env.cost_estimate().budget().reset_unlimited();
    let cards: std::vec::Vec<Card> = (0..HASHES).map(|n| deal(&w, n)).collect();
    let mut dice = Dice(0xC0FFEE);
    let mut worked = [0u32; 15];

    for step in 0..STEPS {
        let id = dice.roll(HASHES);
        let card = &cards[id as usize];
        let amount = i128::from(1 + dice.roll(50)) * 100_000;
        let bond = i128::from(1 + dice.roll(20)) * 100_000;
        let deadline = w.env.ledger().timestamp() + 30 + dice.roll(1500);
        let funder = if dice.roll(2) == 0 { &w.provider } else { &w.payer };
        let action = dice.roll(15);
        let ok = match action {
            0 | 1 => w.skyjar.try_pay(&w.payer, &w.provider, &amount, &bond, &card.invoice, &deadline).is_ok(),
            2 => w.skyjar.try_claim(&w.provider, &card.preimage).is_ok(),
            3 => w.skyjar.try_cancel_payment(&w.provider, &card.hash).is_ok(),
            4 => w.skyjar.try_refund_payment(&w.provider, &card.hash).is_ok(),
            5 => w.skyjar.try_lock(funder, &w.receiver, &amount, &card.hash, &deadline).is_ok(),
            6 => w.skyjar.try_claim_lock(funder, &card.preimage).is_ok(),
            7 => w.skyjar.try_return_lock(funder, &card.hash).is_ok(),
            8 => w.skyjar.try_deliver(&w.provider, &card.id, &w.receiver, &amount).is_ok(),
            9 => w.skyjar.try_claim_unpaid(&card.invoice, &card.preimage, &card.terms).is_ok(),
            10 => w.skyjar.try_order(&id, &w.payer, &w.provider, &amount, &bond, &deadline).is_ok(),
            11 => w.skyjar.try_settle_order(&w.provider, &id).is_ok(),
            12 => w.skyjar.try_cancel_order(&w.provider, &id).is_ok(),
            13 => w.skyjar.try_refund_order(&w.provider, &id).is_ok(),
            _ => {
                w.wait(1 + dice.roll(120));
                true
            }
        };
        worked[action as usize] += u32::from(ok);
        assert_eq!(w.balance(&w.skyjar.address), owed(&w, &cards), "step {step}, action {action}, card {id}");
    }
    // A run where some call never worked would prove nothing about it.
    assert!(worked.iter().all(|times| *times > 0), "{worked:?}");
}
