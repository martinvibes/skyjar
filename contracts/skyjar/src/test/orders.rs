//! Things that can fail to arrive.

use super::*;
use crate::{Error, EscrowState};

const AMOUNT: i128 = 5 * USDC;
const BOND: i128 = USDC / 2;

fn open(w: &World, id: u64) {
    w.skyjar.order(&id, &w.payer, &w.provider, &AMOUNT, &BOND, &(START + 600));
}

#[test]
fn delivering_pays_the_seller() {
    let w = World::new();
    let (payer, seller) = (w.balance(&w.payer), w.balance(&w.provider));
    open(&w, 1);
    w.skyjar.settle_order(&w.provider, &1);
    assert_eq!((w.balance(&w.payer), w.balance(&w.provider)), (payer - AMOUNT, seller + AMOUNT));
    assert_eq!(w.skyjar.get_order(&w.provider, &1).unwrap().state, EscrowState::Settled);
    assert_eq!(w.skyjar.try_cancel_order(&w.provider, &1), Err(Ok(Error::AlreadySettled)));
}

#[test]
fn cancelling_refunds_the_payer() {
    let w = World::new();
    let (payer, seller) = (w.balance(&w.payer), w.balance(&w.provider));
    open(&w, 1);
    w.skyjar.cancel_order(&w.provider, &1);
    assert_eq!((w.balance(&w.payer), w.balance(&w.provider)), (payer, seller));
    assert_eq!(w.skyjar.try_settle_order(&w.provider, &1), Err(Ok(Error::AlreadySettled)));
}

#[test]
fn a_seller_that_goes_quiet_loses_its_bond() {
    let w = World::new();
    let payer = w.balance(&w.payer);
    open(&w, 1);
    assert_eq!(w.skyjar.try_refund_order(&w.provider, &1), Err(Ok(Error::TooEarly)));
    w.wait(600);
    assert_eq!(w.skyjar.try_cancel_order(&w.provider, &1), Err(Ok(Error::DeadlinePassed)));
    w.skyjar.refund_order(&w.provider, &1);
    assert_eq!(w.balance(&w.payer), payer + BOND);
}

#[test]
fn an_order_number_is_used_once() {
    let w = World::new();
    open(&w, 1);
    let again = w.skyjar.try_order(&1, &w.payer, &w.provider, &AMOUNT, &BOND, &(START + 600));
    assert_eq!(again, Err(Ok(Error::DuplicateOrder)));
}

#[test]
fn a_stranger_cannot_take_an_order_number() {
    let w = World::new();
    let (stranger, accomplice) = (w.person(), w.person());
    w.skyjar.order(&1, &accomplice, &stranger, &1, &1, &(START + 600));
    open(&w, 1);
    w.skyjar.settle_order(&w.provider, &1);
    assert_eq!(w.skyjar.get_order(&stranger, &1).unwrap().state, EscrowState::Open);
}

#[test]
fn only_the_seller_can_settle_or_cancel() {
    let w = World::new();
    open(&w, 1);
    w.env.set_auths(&[]);
    assert!(w.skyjar.try_settle_order(&w.provider, &1).is_err());
    assert!(w.skyjar.try_cancel_order(&w.provider, &1).is_err());
    assert_eq!(w.skyjar.get_order(&w.provider, &1).unwrap().state, EscrowState::Open);
}
