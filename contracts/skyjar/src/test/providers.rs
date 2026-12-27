//! Joining, depositing and leaving.

use super::*;
use crate::Error;

#[test]
fn a_provider_joins_with_a_node_it_can_sign_for() {
    let w = World::new();
    let newcomer = w.person();
    let key = w.skyjar.join(&newcomer, &w.node_proof(&node(2), &newcomer), &(50 * USDC));
    assert_eq!(key.to_array(), node(2).key.serialize());
    assert_eq!(w.skyjar.provider_of(&key), Some(newcomer.clone()));
    assert_eq!(w.skyjar.get_provider(&newcomer).unwrap().deposit, 50 * USDC);
}

/// Node keys are public. Without a proof, anyone could register somebody
/// else's node and keep its owner out.
#[test]
fn nobody_can_register_a_node_that_is_not_theirs() {
    let w = World::new();
    let thief = w.person();
    let for_the_owner = w.node_proof(&node(2), &w.payer);
    assert_eq!(w.skyjar.try_join(&thief, &for_the_owner, &USDC), Err(Ok(Error::BadNodeProof)));
    let ordinary_invoice = w.bytes(Invoice::for_secret([3; 32]).sign(&node(2)));
    assert_eq!(w.skyjar.try_join(&thief, &ordinary_invoice, &USDC), Err(Ok(Error::BadNodeProof)));
}

#[test]
fn one_node_and_one_address_per_provider() {
    let w = World::new();
    let twice = w.skyjar.try_join(&w.provider, &w.node_proof(&node(2), &w.provider), &USDC);
    assert_eq!(twice, Err(Ok(Error::ProviderExists)));
    let newcomer = w.person();
    let taken = w.skyjar.try_join(&newcomer, &w.node_proof(&w.provider_node, &newcomer), &USDC);
    assert_eq!(taken, Err(Ok(Error::NodeKeyInUse)));
}

#[test]
fn the_deposit_stays_until_the_notice_runs_out() {
    let w = World::new();
    let before = w.balance(&w.provider);
    assert_eq!(w.skyjar.try_withdraw(&w.provider, &USDC), Err(Ok(Error::TooEarly)));
    w.skyjar.leave(&w.provider);
    assert_eq!(w.skyjar.get_provider(&w.provider).unwrap().leave_after, START + NOTICE);
    w.wait(NOTICE - 1);
    assert_eq!(w.skyjar.try_withdraw(&w.provider, &USDC), Err(Ok(Error::TooEarly)));
    w.wait(1);
    assert_eq!(w.skyjar.try_withdraw(&w.provider, &(DEPOSIT + 1)), Err(Ok(Error::InsufficientDeposit)));
    w.skyjar.withdraw(&w.provider, &DEPOSIT);
    assert_eq!(w.balance(&w.provider), before + DEPOSIT);
    assert_eq!(w.skyjar.get_provider(&w.provider), None);
}

#[test]
fn a_provider_that_left_can_come_back() {
    let w = World::new();
    w.skyjar.leave(&w.provider);
    w.wait(NOTICE);
    w.skyjar.withdraw(&w.provider, &DEPOSIT);
    w.skyjar.join(&w.provider, &w.node_proof(&w.provider_node, &w.provider), &USDC);
    assert_eq!(w.deposit(), USDC);
}

#[test]
fn topping_up_grows_the_deposit() {
    let w = World::new();
    w.skyjar.top_up(&w.provider, &(5 * USDC));
    assert_eq!(w.deposit(), DEPOSIT + 5 * USDC);
    assert_eq!(w.skyjar.try_top_up(&w.payer, &USDC), Err(Ok(Error::ProviderNotFound)));
    assert_eq!(w.skyjar.try_top_up(&w.provider, &0), Err(Ok(Error::InvalidAmount)));
}

/// A notice given once must not leave the door open for good: a provider that
/// goes on working has to give notice again.
#[test]
fn topping_up_takes_an_old_notice_back() {
    let w = World::new();
    w.skyjar.leave(&w.provider);
    w.wait(200 * 24 * 3600);
    w.skyjar.top_up(&w.provider, &USDC);
    assert_eq!(w.skyjar.get_provider(&w.provider).unwrap().leave_after, 0);
    assert_eq!(w.skyjar.try_withdraw(&w.provider, &USDC), Err(Ok(Error::TooEarly)));
}

/// Moving someone's money, or their deposit, takes their signature.
#[test]
fn nothing_moves_without_its_owners_signature() {
    let w = World::new();
    let (invoice, hash) = (w.bytes(Invoice::for_secret([3; 32]).sign(&node(7))), w.b32([3; 32]));
    let proof = w.node_proof(&node(2), &w.payer);
    let later = START + 600;
    w.env.set_auths(&[]);
    assert!(w.skyjar.try_join(&w.payer, &proof, &USDC).is_err());
    assert!(w.skyjar.try_top_up(&w.provider, &USDC).is_err());
    assert!(w.skyjar.try_leave(&w.provider).is_err());
    assert!(w.skyjar.try_withdraw(&w.provider, &USDC).is_err());
    assert!(w.skyjar.try_pay(&w.payer, &w.provider, &USDC, &USDC, &invoice, &later).is_err());
    assert!(w.skyjar.try_lock(&w.payer, &w.receiver, &USDC, &hash, &later).is_err());
    assert!(w.skyjar.try_deliver(&w.provider, &hash, &w.receiver, &USDC).is_err());
    assert!(w.skyjar.try_order(&1, &w.payer, &w.provider, &USDC, &USDC, &later).is_err());
    assert_eq!((w.balance(&w.payer), w.deposit()), (FUNDS, DEPOSIT));
}
