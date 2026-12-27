//! USDC pays a Lightning invoice.

use super::*;
use crate::{Error, EscrowState};

const AMOUNT: i128 = 10 * USDC;
const BOND: i128 = USDC / 2;
const SECRET: [u8; 32] = [11; 32];

impl World {
    /// Open a payment for an invoice from someone else's node. An hour to settle.
    fn open_payment(&self, secret: [u8; 32]) -> BytesN<32> {
        let invoice = self.bytes(Invoice::for_secret(secret).sign(&node(7)));
        self.skyjar.pay(&self.payer, &self.provider, &AMOUNT, &BOND, &invoice, &(START + 3600))
    }
}

#[test]
fn the_receipt_pays_the_provider_and_returns_its_bond() {
    let w = World::new();
    let (payer, provider) = (w.balance(&w.payer), w.balance(&w.provider));
    let hash = w.open_payment(SECRET);
    assert_eq!(hash.to_array(), hash_of(&SECRET));
    assert_eq!(w.balance(&w.payer), payer - AMOUNT);
    assert_eq!(w.balance(&w.provider), provider - BOND);

    w.skyjar.claim(&w.provider, &w.b32(SECRET));
    assert_eq!(w.balance(&w.provider), provider + AMOUNT);
    assert_eq!(w.skyjar.get_payment(&w.provider, &hash).unwrap().state, EscrowState::Settled);
    assert_eq!(w.skyjar.get_receipt(&hash), Some(w.b32(SECRET)));
    assert_eq!(w.skyjar.try_claim(&w.provider, &w.b32(SECRET)), Err(Ok(Error::AlreadySettled)));
}

#[test]
fn a_wrong_secret_releases_nothing() {
    let w = World::new();
    w.open_payment(SECRET);
    assert_eq!(w.skyjar.try_claim(&w.provider, &w.b32([12; 32])), Err(Ok(Error::NotFound)));
}

/// A payer who locks a crumb on the same hash must not be able to swallow the
/// provider's claim and then take the refund.
#[test]
fn a_lock_on_the_same_hash_does_not_touch_the_payment() {
    let w = World::new();
    let provider = w.balance(&w.provider);
    let hash = w.open_payment(SECRET);
    w.skyjar.lock(&w.payer, &w.payer, &1, &hash, &(START + 3600));
    w.skyjar.claim(&w.provider, &w.b32(SECRET));
    assert_eq!(w.balance(&w.provider), provider + AMOUNT);
    w.wait(3601);
    assert_eq!(w.skyjar.try_refund_payment(&w.provider, &hash), Err(Ok(Error::AlreadySettled)));
}

#[test]
fn cancelling_refunds_at_once_and_the_invoice_can_be_tried_again() {
    let w = World::new();
    let (payer, provider) = (w.balance(&w.payer), w.balance(&w.provider));
    let hash = w.open_payment(SECRET);
    w.skyjar.cancel_payment(&w.provider, &hash);
    assert_eq!((w.balance(&w.payer), w.balance(&w.provider)), (payer, provider));
    assert_eq!(w.skyjar.try_claim(&w.provider, &w.b32(SECRET)), Err(Ok(Error::AlreadySettled)));

    w.open_payment(SECRET);
    w.skyjar.claim(&w.provider, &w.b32(SECRET));
    assert_eq!(w.balance(&w.provider), provider + AMOUNT);
}

/// Otherwise a provider could hold someone's money for days, and then walk away
/// with its bond a second before the refund.
#[test]
fn a_provider_that_stalled_cannot_cancel_its_way_out() {
    let w = World::new();
    let payer = w.balance(&w.payer);
    let hash = w.open_payment(SECRET);
    w.wait(3600);
    assert_eq!(w.skyjar.try_cancel_payment(&w.provider, &hash), Err(Ok(Error::DeadlinePassed)));
    w.skyjar.refund_payment(&w.provider, &hash);
    assert_eq!(w.balance(&w.payer), payer + BOND);
}

#[test]
fn a_missed_deadline_refunds_the_payer_with_the_bond() {
    let w = World::new();
    let (payer, provider) = (w.balance(&w.payer), w.balance(&w.provider));
    let hash = w.open_payment(SECRET);
    assert_eq!(w.skyjar.try_refund_payment(&w.provider, &hash), Err(Ok(Error::TooEarly)));
    w.wait(3600);
    w.skyjar.refund_payment(&w.provider, &hash);
    assert_eq!(w.balance(&w.payer), payer + BOND);
    assert_eq!(w.balance(&w.provider), provider - BOND);
    assert_eq!(w.skyjar.try_claim(&w.provider, &w.b32(SECRET)), Err(Ok(Error::AlreadySettled)));
}

/// Late is not lost: the invoice was paid, so until somebody asks for the
/// refund the receipt still works.
#[test]
fn a_late_receipt_still_works_until_the_refund() {
    let w = World::new();
    let provider = w.balance(&w.provider);
    w.open_payment(SECRET);
    w.wait(7200);
    w.skyjar.claim(&w.provider, &w.b32(SECRET));
    assert_eq!(w.balance(&w.provider), provider + AMOUNT);
}

#[test]
fn an_invoice_is_paid_once() {
    let w = World::new();
    let invoice = w.bytes(Invoice::for_secret(SECRET).sign(&node(7)));
    let again = || w.skyjar.try_pay(&w.payer, &w.provider, &AMOUNT, &BOND, &invoice, &(START + 3600));
    w.open_payment(SECRET);
    assert_eq!(again(), Err(Ok(Error::DuplicatePayment)));
    w.skyjar.claim(&w.provider, &w.b32(SECRET));
    assert_eq!(again(), Err(Ok(Error::DuplicatePayment)));
}

/// Joining is open to everyone, so a stranger can be a provider and a payer at
/// once. That must not let them use up other people's invoices.
#[test]
fn a_stranger_cannot_block_an_invoice() {
    let w = World::new();
    let (stranger, accomplice) = (w.person(), w.person());
    w.skyjar.join(&stranger, &w.node_proof(&node(2), &stranger), &1);
    let invoice = w.bytes(Invoice::for_secret(SECRET).sign(&node(7)));
    w.skyjar.pay(&accomplice, &stranger, &1, &1, &invoice, &(START + 3600));

    let provider = w.balance(&w.provider);
    w.open_payment(SECRET);
    w.skyjar.claim(&w.provider, &w.b32(SECRET));
    assert_eq!(w.balance(&w.provider), provider + AMOUNT);
}

/// Secrets shown here are public. A second provider could use one to earn the
/// USDC for an invoice it never paid.
#[test]
fn an_invoice_whose_secret_is_out_cannot_be_paid_again() {
    let w = World::new();
    w.open_payment(SECRET);
    w.skyjar.claim(&w.provider, &w.b32(SECRET));

    let second = w.person();
    w.skyjar.join(&second, &w.node_proof(&node(2), &second), &USDC);
    let invoice = w.bytes(Invoice::for_secret(SECRET).sign(&node(7)));
    let again = w.skyjar.try_pay(&w.payer, &second, &AMOUNT, &BOND, &invoice, &(START + 3600));
    assert_eq!(again, Err(Ok(Error::DuplicatePayment)));
}

#[test]
fn refuses_payments_that_could_not_work() {
    let w = World::new();
    let nobody = w.person();
    let good = Invoice::for_secret(SECRET);
    let attempt = |provider: &Address, amount: i128, bond: i128, invoice: &Invoice, deadline: u64| {
        let invoice = w.bytes(invoice.sign(&node(7)));
        w.skyjar.try_pay(&w.payer, provider, &amount, &bond, &invoice, &deadline).err().unwrap().unwrap()
    };
    let later = START + 3600;
    let no_amount = Invoice { msat: None, ..good.clone() };
    let expired = Invoice { timestamp: START - 3600, ..good.clone() };
    assert_eq!(attempt(&w.provider, 0, BOND, &good, later), Error::InvalidAmount);
    assert_eq!(attempt(&w.provider, AMOUNT, 0, &good, later), Error::InvalidAmount);
    assert_eq!(attempt(&w.provider, AMOUNT, BOND, &good, START + 59), Error::DeadlineTooSoon);
    assert_eq!(attempt(&w.provider, AMOUNT, BOND, &good, START + 31 * 24 * 3600), Error::DeadlineTooFar);
    assert_eq!(attempt(&nobody, AMOUNT, BOND, &good, later), Error::ProviderNotFound);
    assert_eq!(attempt(&w.provider, AMOUNT, BOND, &no_amount, later), Error::InvoiceNoAmount);
    assert_eq!(attempt(&w.provider, AMOUNT, BOND, &expired, later), Error::InvoiceExpired);
}

#[test]
fn only_the_provider_can_cancel() {
    let w = World::new();
    let hash = w.open_payment(SECRET);
    w.env.set_auths(&[]);
    assert!(w.skyjar.try_cancel_payment(&w.provider, &hash).is_err());
    assert_eq!(w.skyjar.get_payment(&w.provider, &hash).unwrap().state, EscrowState::Open);
}
