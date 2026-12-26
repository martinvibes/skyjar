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
    Payment(BytesN<32>),
    /// Keyed by who funded it, so locking a hash first cannot block anyone else.
    Lock(Address, BytesN<32>),
    /// Keyed by who delivered, so one provider cannot answer for another.
    Delivery(Address, BytesN<32>),
    Order(u64),
    /// USDC that could not be sent, waiting for its owner.
    Pending(Address),
}

pub fn load<V: TryFromVal<Env, Val>>(env: &Env, key: &Key) -> Option<V> {
    env.storage().persistent().get(key)
}

pub fn exists(env: &Env, key: &Key) -> bool {
    env.storage().persistent().has(key)
}

/// Write a record, and keep both it and the contract alive for a month.
pub fn save<V: IntoVal<Env, Val>>(env: &Env, key: &Key, value: &V) {
    env.storage().persistent().set(key, value);
    renew(env, key);
    env.storage().instance().extend_ttl(RENEW_BELOW, KEEP);
}

pub fn renew(env: &Env, key: &Key) {
    env.storage().persistent().extend_ttl(key, RENEW_BELOW, KEEP);
}

pub fn remove(env: &Env, key: &Key) {
    env.storage().persistent().remove(key);
}
