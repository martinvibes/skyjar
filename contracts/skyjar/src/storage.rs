//! Where the contract keeps its records, and for how long.

use soroban_sdk::{contracttype, Address, BytesN, Env, IntoVal, TryFromVal, Val};

/// Ledgers in a day, at five seconds each.
const DAY: u32 = 17_280;
const KEEP: u32 = 30 * DAY;
const RENEW_BELOW: u32 = 14 * DAY;

#[contracttype]
#[derive(Clone)]
pub enum Key {
    /// The USDC token contract. Instance storage.
    Token,
    /// Seconds between `leave` and `withdraw`. Instance storage.
    NoticePeriod,
    Provider(Address),
    ProviderByNode(BytesN<33>),
    // Payments, locks and orders are keyed by whose money or work it is as
    // well, so nobody can take a hash or a number to keep someone else out.
    /// The provider, and the payment hash.
    Payment(Address, BytesN<32>),
    /// Whoever funded it, and the payment hash.
    Lock(Address, BytesN<32>),
    /// The seller, and the number it chose.
    Order(Address, u64),
    /// The node, and the id of the invoice it signed. Not the payment hash: a
    /// node could put one hash on many invoices, and answer for them all at once.
    Delivery(BytesN<33>, BytesN<32>),
    /// The secret behind a payment hash, once it has been shown here.
    Receipt(BytesN<32>),
    /// USDC that could not be sent, waiting for its owner.
    Pending(Address),
}

pub fn load<V: TryFromVal<Env, Val>>(env: &Env, key: &Key) -> Option<V> {
    env.storage().persistent().get(key)
}

pub fn exists(env: &Env, key: &Key) -> bool {
    env.storage().persistent().has(key)
}

/// Write a record that stays for at least a month, and keep the contract alive.
pub fn save<V: IntoVal<Env, Val>>(env: &Env, key: &Key, value: &V) {
    env.storage().persistent().set(key, value);
    env.storage().persistent().extend_ttl(key, KEEP, KEEP);
    env.storage().instance().extend_ttl(RENEW_BELOW, KEEP);
}

/// Keep a record that is read often but changes rarely.
pub fn renew(env: &Env, key: &Key) {
    env.storage().persistent().extend_ttl(key, RENEW_BELOW, KEEP);
}

pub fn remove(env: &Env, key: &Key) {
    env.storage().persistent().remove(key);
}
