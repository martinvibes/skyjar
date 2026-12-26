#![no_std]
extern crate alloc;

mod bolt11;
mod error;
mod sha256;
mod types;

#[cfg(test)]
mod test;

use alloc::vec::Vec;
use soroban_sdk::{
    contract, contractimpl, contracttype, token, Address, Bytes, BytesN, Env, Symbol,
};

pub use crate::error::Error;
pub use crate::types::{Delivery, EscrowState, InvoiceInfo, Lock, LockState, Order, Payment, Provider};

const MIN_DEADLINE_GAP: u64 = 60;
const BPS: i128 = 10_000;
const BONUS_BPS: i128 = 1_000; // 10% paid to the receiver on a caught cheat
const USDC_DECIMALS: i128 = 10_000_000; // 7 decimals
const TTL_THRESHOLD: u32 = 100_000;
const TTL_EXTEND: u32 = 500_000;

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Token,
    NoticePeriod,
    Provider(Address),
    ProviderByNode(BytesN<33>),
    Payment(BytesN<32>),
    Lock(BytesN<32>),
    Delivery(BytesN<32>),
    Order(u64),
    Pending(Address),
}

#[contract]
pub struct Skyjar;

#[contractimpl]
impl Skyjar {
    /// Deploy with the USDC token the rail settles in and the notice period
    /// (seconds) a provider must serve before withdrawing its deposit.
    /// There is no admin and no upgrade entry point.
    pub fn __constructor(env: Env, token: Address, notice_period: u64) {
        set_persistent(&env, &DataKey::Token, &token);
        set_persistent(&env, &DataKey::NoticePeriod, &notice_period);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    pub fn token(env: Env) -> Address {
        get_persistent(&env, &DataKey::Token).expect("token set in constructor")
    }

    pub fn notice_period(env: Env) -> u64 {
        get_persistent(&env, &DataKey::NoticePeriod).unwrap_or(0)
    }

    /// Parse and verify a BOLT11 invoice: checks the bech32 checksum, recovers
    /// the signing node's pubkey and returns the fields the contract uses.
    pub fn parse_invoice(env: Env, invoice: Bytes) -> Result<InvoiceInfo, Error> {
        verify_invoice(&env, &invoice)
    }

    pub fn get_provider(env: Env, provider: Address) -> Option<Provider> {
        env.storage().persistent().get(&DataKey::Provider(provider))
    }

    pub fn get_payment(env: Env, payment_hash: BytesN<32>) -> Option<Payment> {
        env.storage().persistent().get(&DataKey::Payment(payment_hash))
    }

    pub fn get_lock(env: Env, hash: BytesN<32>) -> Option<Lock> {
        env.storage().persistent().get(&DataKey::Lock(hash))
    }

    pub fn get_delivery(env: Env, payment_hash: BytesN<32>) -> Option<Delivery> {
        env.storage().persistent().get(&DataKey::Delivery(payment_hash))
    }

    pub fn get_order(env: Env, order_id: u64) -> Option<Order> {
        env.storage().persistent().get(&DataKey::Order(order_id))
    }

    pub fn pending(env: Env, owner: Address) -> i128 {
        env.storage().persistent().get(&DataKey::Pending(owner)).unwrap_or(0)
    }

    // ---------------------------------------------------------------------
    // Providers
    // ---------------------------------------------------------------------

    /// Register a provider with its Lightning node pubkey and an initial USDC
    /// deposit that backs instant deliveries and `claim_unpaid` clawbacks.
    pub fn join(env: Env, provider: Address, node_pubkey: BytesN<33>, deposit: i128) -> Result<(), Error> {
        provider.require_auth();
        if deposit <= 0 {
            return Err(Error::InvalidAmount);
        }
        let key_bytes = node_pubkey.to_array();
        if key_bytes[0] != 0x02 && key_bytes[0] != 0x03 {
            return Err(Error::BadNodeKey);
        }
        if env.storage().persistent().has(&DataKey::Provider(provider.clone())) {
            return Err(Error::ProviderExists);
        }
        if env.storage().persistent().has(&DataKey::ProviderByNode(node_pubkey.clone())) {
            return Err(Error::NodeKeyInUse);
        }
        let token = Self::token(env.clone());
        token::TokenClient::new(&env, &token).transfer(&provider, &env.current_contract_address(), &deposit);

        let record = Provider { node_pubkey: node_pubkey.clone(), deposit, leave_after: 0 };
        set_persistent(&env, &DataKey::Provider(provider.clone()), &record);
        set_persistent(&env, &DataKey::ProviderByNode(node_pubkey), &provider);
        env.events().publish((Symbol::new(&env, "provider_joined"), provider), deposit);
        Ok(())
    }

    pub fn top_up(env: Env, provider: Address, amount: i128) -> Result<(), Error> {
        provider.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let mut record = get_provider(&env, &provider)?;
        let token = Self::token(env.clone());
        token::TokenClient::new(&env, &token).transfer(&provider, &env.current_contract_address(), &amount);
        record.deposit = record.deposit.checked_add(amount).ok_or(Error::InvalidAmount)?;
        set_persistent(&env, &DataKey::Provider(provider.clone()), &record);
        env.events().publish((Symbol::new(&env, "provider_topped_up"), provider), amount);
        Ok(())
    }

    /// Start the clock on leaving. Withdrawal unlocks after the notice period.
    pub fn leave(env: Env, provider: Address) -> Result<(), Error> {
        provider.require_auth();
        let mut record = get_provider(&env, &provider)?;
        record.leave_after = env.ledger().timestamp().saturating_add(Self::notice_period(env.clone()));
        set_persistent(&env, &DataKey::Provider(provider), &record);
        Ok(())
    }

    pub fn withdraw(env: Env, provider: Address, amount: i128) -> Result<(), Error> {
        provider.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let mut record = get_provider(&env, &provider)?;
        if record.leave_after == 0 || env.ledger().timestamp() < record.leave_after {
            return Err(Error::NoticeNotServed);
        }
        if amount > record.deposit {
            return Err(Error::InsufficientDeposit);
        }
        record.deposit -= amount;
        let token = Self::token(env.clone());
        token::TokenClient::new(&env, &token).transfer(&env.current_contract_address(), &provider, &amount);

        if record.deposit == 0 {
            env.storage().persistent().remove(&DataKey::Provider(provider.clone()));
            env.storage().persistent().remove(&DataKey::ProviderByNode(record.node_pubkey));
        } else {
            set_persistent(&env, &DataKey::Provider(provider.clone()), &record);
        }
        env.events().publish((Symbol::new(&env, "provider_withdrew"), provider), amount);
        Ok(())
    }

    // ---------------------------------------------------------------------
    // Money out: USDC pays a Lightning invoice
    // ---------------------------------------------------------------------

    /// Payer and provider sign one transaction. The contract verifies the
    /// invoice was signed by the provider's node, then locks the payer's USDC
    /// and the provider's bond until the preimage is revealed or the deadline.
    pub fn pay(
        env: Env,
        payer: Address,
        provider: Address,
        amount: i128,
        bond: i128,
        invoice: Bytes,
        deadline: u64,
    ) -> Result<BytesN<32>, Error> {
        payer.require_auth();
        provider.require_auth();
        if amount <= 0 || bond <= 0 {
            return Err(Error::InvalidAmount);
        }
        let now = env.ledger().timestamp();
        if deadline < now.saturating_add(MIN_DEADLINE_GAP) {
            return Err(Error::DeadlineTooSoon);
        }
        // The provider must be registered, but the invoice may be issued by
        // any node: the provider only learns the preimage by actually paying
        // it, and its bond pays for stalling.
        get_provider(&env, &provider)?;
        let info = verify_invoice(&env, &invoice)?;
        let msat = info.msat;
        if msat == 0 {
            return Err(Error::InvoiceNoAmount);
        }
        if info.timestamp.saturating_add(info.expiry) <= now {
            return Err(Error::InvoiceExpired);
        }
        let hash = info.payment_hash.clone();
        if env.storage().persistent().has(&DataKey::Payment(hash.clone())) {
            return Err(Error::DuplicatePayment);
        }

        let token = Self::token(env.clone());
        let client = token::TokenClient::new(&env, &token);
        client.transfer(&payer, &env.current_contract_address(), &amount);
        client.transfer(&provider, &env.current_contract_address(), &bond);

        let payment = Payment {
            payer: payer.clone(),
            provider: provider.clone(),
            amount,
            bond,
            msat,
            deadline,
            state: EscrowState::Open,
        };
        set_persistent(&env, &DataKey::Payment(hash.clone()), &payment);
        env.events().publish(
            (Symbol::new(&env, "payment_opened"), hash.clone()),
            (payer, provider, amount, bond, deadline),
        );
        Ok(hash)
    }

    /// Reveal the Lightning preimage. If it matches an open payment the
    /// provider is paid and its bond returned; if it matches an open lock the
    /// receiver is paid. The preimage stays public as a receipt.
    pub fn claim(env: Env, preimage: BytesN<32>) -> Result<(), Error> {
        let hash = sha256_hash(&env, &preimage);

        if let Some(mut lock) = env.storage().persistent().get::<_, Lock>(&DataKey::Lock(hash.clone())) {
            if lock.state != LockState::Open {
                return Err(Error::AlreadySettled);
            }
            lock.state = LockState::Claimed;
            set_persistent(&env, &DataKey::Lock(hash.clone()), &lock);
            let token = Self::token(env.clone());
            payout(&env, &token, &lock.receiver, lock.amount);
            env.events().publish(
                (Symbol::new(&env, "lock_claimed"), hash),
                (lock.receiver, lock.amount),
            );
            return Ok(());
        }

        if let Some(mut payment) = env.storage().persistent().get::<_, Payment>(&DataKey::Payment(hash.clone())) {
            if payment.state != EscrowState::Open {
                return Err(Error::AlreadySettled);
            }
            payment.state = EscrowState::Settled;
            set_persistent_payment(&env, &hash, &payment);
            let token = Self::token(env.clone());
            payout(&env, &token, &payment.provider, payment.amount + payment.bond);
            env.events().publish(
                (Symbol::new(&env, "payment_claimed"), hash),
                (payment.provider, payment.amount, payment.bond),
            );
            return Ok(());
        }

        Err(Error::NotFound)
    }

    /// Provider gives up on an open payment: payer refunded at once, bond returned.
    pub fn cancel_payment(env: Env, payment_hash: BytesN<32>) -> Result<(), Error> {
        let mut payment = get_payment(&env, &payment_hash)?;
        payment.provider.require_auth();
        if payment.state != EscrowState::Open {
            return Err(Error::AlreadySettled);
        }
        payment.state = EscrowState::Cancelled;
        set_persistent(&env, &DataKey::Payment(payment_hash.clone()), &payment);
        let token = Self::token(env.clone());
        payout(&env, &token, &payment.payer, payment.amount);
        payout(&env, &token, &payment.provider, payment.bond);
        env.events().publish(
            (Symbol::new(&env, "payment_cancelled"), payment_hash),
            (payment.payer, payment.amount),
        );
        Ok(())
    }

    /// Anyone may call after the deadline. The payer gets everything back,
    /// including the provider's bond.
    pub fn refund_payment(env: Env, payment_hash: BytesN<32>) -> Result<(), Error> {
        let mut payment = get_payment(&env, &payment_hash)?;
        if payment.state != EscrowState::Open {
            return Err(Error::AlreadySettled);
        }
        if env.ledger().timestamp() < payment.deadline {
            return Err(Error::DeadlinePassed);
        }
        payment.state = EscrowState::Refunded;
        set_persistent(&env, &DataKey::Payment(payment_hash.clone()), &payment);
        let token = Self::token(env.clone());
        payout(&env, &token, &payment.payer, payment.amount + payment.bond);
        env.events().publish(
            (Symbol::new(&env, "payment_refunded"), payment_hash),
            (payment.payer, payment.amount, payment.bond),
        );
        Ok(())
    }

    // ---------------------------------------------------------------------
    // Money in, locked: payment links
    // ---------------------------------------------------------------------

    /// Provider locks USDC for `receiver` against a Lightning payment hash.
    /// The receiver (or anyone holding the secret) claims it with `claim`.
    pub fn lock(
        env: Env,
        provider: Address,
        receiver: Address,
        amount: i128,
        hash: BytesN<32>,
        deadline: u64,
    ) -> Result<(), Error> {
        provider.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let now = env.ledger().timestamp();
        if deadline < now.saturating_add(MIN_DEADLINE_GAP) {
            return Err(Error::DeadlineTooSoon);
        }
        get_provider(&env, &provider)?;
        if env.storage().persistent().has(&DataKey::Lock(hash.clone())) {
            return Err(Error::DuplicateLock);
        }
        let token = Self::token(env.clone());
        token::TokenClient::new(&env, &token).transfer(&provider, &env.current_contract_address(), &amount);

        let record = Lock { provider: provider.clone(), receiver: receiver.clone(), amount, deadline, state: LockState::Open };
        set_persistent(&env, &DataKey::Lock(hash.clone()), &record);
        env.events().publish(
            (Symbol::new(&env, "lock_opened"), hash),
            (provider, receiver, amount, deadline),
        );
        Ok(())
    }

    /// A Stellar payer locks their own USDC for `receiver` against a hash.
    /// The receiver claims it by revealing the secret preimage with `claim`;
    /// if they never do, anyone can call `return_lock` after the deadline and
    /// the USDC goes back to the payer. Used for payment links paid in USDC.
    pub fn escrow(
        env: Env,
        payer: Address,
        receiver: Address,
        amount: i128,
        hash: BytesN<32>,
        deadline: u64,
    ) -> Result<(), Error> {
        payer.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let now = env.ledger().timestamp();
        if deadline < now.saturating_add(MIN_DEADLINE_GAP) {
            return Err(Error::DeadlineTooSoon);
        }
        if env.storage().persistent().has(&DataKey::Lock(hash.clone())) {
            return Err(Error::DuplicateLock);
        }
        let token = Self::token(env.clone());
        token::TokenClient::new(&env, &token).transfer(&payer, &env.current_contract_address(), &amount);

        // A payer escrow is stored as a Lock whose `provider` field is the
        // payer: that is who `return_lock` refunds after the deadline.
        let record = Lock { provider: payer.clone(), receiver: receiver.clone(), amount, deadline, state: LockState::Open };
        set_persistent(&env, &DataKey::Lock(hash.clone()), &record);
        env.events().publish(
            (Symbol::new(&env, "escrow_opened"), hash),
            (payer, receiver, amount, deadline),
        );
        Ok(())
    }

    /// After the deadline an unclaimed lock (or payer escrow) returns to
    /// whoever funded it.
    pub fn return_lock(env: Env, hash: BytesN<32>) -> Result<(), Error> {
        let mut lock = get_lock(&env, &hash)?;
        if lock.state != LockState::Open {
            return Err(Error::AlreadySettled);
        }
        if env.ledger().timestamp() < lock.deadline {
            return Err(Error::DeadlinePassed);
        }
        lock.state = LockState::Returned;
        set_persistent(&env, &DataKey::Lock(hash.clone()), &lock);
        let token = Self::token(env.clone());
        payout(&env, &token, &lock.provider, lock.amount);
        env.events().publish((Symbol::new(&env, "lock_returned"), hash), lock.amount);
        Ok(())
    }

    // ---------------------------------------------------------------------
    // Money in, instant: Lightning addresses
    // ---------------------------------------------------------------------

    /// Provider records that it has paid `receiver` for a Lightning payment,
    /// moving `amount` from its deposit. A delivery cannot be claimed twice.
    pub fn deliver(env: Env, provider: Address, payment_hash: BytesN<32>, receiver: Address, amount: i128) -> Result<(), Error> {
        provider.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if env.storage().persistent().has(&DataKey::Delivery(payment_hash.clone())) {
            return Err(Error::AlreadyDelivered);
        }
        let mut record = get_provider(&env, &provider)?;
        if amount > record.deposit {
            return Err(Error::InsufficientDeposit);
        }
        record.deposit -= amount;
        set_persistent(&env, &DataKey::Provider(provider.clone()), &record);

        let delivery = Delivery { provider: provider.clone(), receiver: receiver.clone(), amount };
        set_persistent(&env, &DataKey::Delivery(payment_hash.clone()), &delivery);
        let token = Self::token(env.clone());
        payout(&env, &token, &receiver, amount);
        env.events().publish(
            (Symbol::new(&env, "delivered"), payment_hash),
            (provider, receiver, amount),
        );
        Ok(())
    }

    /// Anyone holding the payer's Lightning receipt (invoice + preimage) can
    /// make the provider's deposit pay the receiver, plus a 10% penalty, when
    /// the provider collected the payment and never delivered.
    ///
    /// `terms` is the UTF-8 string `skyjar:v1:<receiver>:<msat_per_usdc>` whose
    /// sha256 the invoice committed to as its description hash.
    pub fn claim_unpaid(
        env: Env,
        invoice: Bytes,
        preimage: BytesN<32>,
        terms: Bytes,
        receiver: Address,
    ) -> Result<i128, Error> {
        let info = verify_invoice(&env, &invoice)?;
        let hash = sha256_hash(&env, &preimage);
        if info.payment_hash != hash {
            return Err(Error::PreimageMismatch);
        }
        if !info.has_description_hash {
            return Err(Error::InvoiceDescriptionMismatch);
        }
        let terms_hash = sha256_bytes(&env, &terms);
        if terms_hash != info.description_hash {
            return Err(Error::InvoiceDescriptionMismatch);
        }
        let (terms_receiver, rate) = parse_terms(&env, &terms)?;
        if terms_receiver != receiver {
            return Err(Error::WrongReceiver);
        }
        if info.msat == 0 || rate == 0 {
            return Err(Error::InvoiceNoAmount);
        }
        if env.storage().persistent().has(&DataKey::Delivery(hash.clone())) {
            return Err(Error::AlreadyDelivered);
        }
        let node = recover_node(&env, &invoice)?;
        let provider_addr: Address = get_persistent(&env, &DataKey::ProviderByNode(node))
            .ok_or(Error::ProviderNotFound)?;
        let mut record = get_provider(&env, &provider_addr)?;

        let owed = ((info.msat as i128) * USDC_DECIMALS) / (rate as i128);
        if owed <= 0 {
            return Err(Error::InvalidAmount);
        }
        let bonus = (owed * BONUS_BPS) / BPS;
        let total = owed + bonus;
        if total > record.deposit {
            return Err(Error::InsufficientDeposit);
        }
        record.deposit -= total;
        set_persistent(&env, &DataKey::Provider(provider_addr.clone()), &record);

        let delivery = Delivery { provider: provider_addr.clone(), receiver: receiver.clone(), amount: owed };
        set_persistent(&env, &DataKey::Delivery(hash.clone()), &delivery);
        let token = Self::token(env.clone());
        payout(&env, &token, &receiver, total);
        env.events().publish(
            (Symbol::new(&env, "unpaid_claimed"), hash),
            (provider_addr, receiver, owed, bonus),
        );
        Ok(total)
    }

    // ---------------------------------------------------------------------
    // Orders: anything that can fail to arrive (airtime, data, ...)
    // ---------------------------------------------------------------------

    pub fn order(
        env: Env,
        order_id: u64,
        payer: Address,
        seller: Address,
        amount: i128,
        bond: i128,
        deadline: u64,
    ) -> Result<(), Error> {
        payer.require_auth();
        seller.require_auth();
        if amount <= 0 || bond <= 0 {
            return Err(Error::InvalidAmount);
        }
        let now = env.ledger().timestamp();
        if deadline < now.saturating_add(MIN_DEADLINE_GAP) {
            return Err(Error::DeadlineTooSoon);
        }
        if env.storage().persistent().has(&DataKey::Order(order_id)) {
            return Err(Error::DuplicatePayment);
        }
        let token = Self::token(env.clone());
        let client = token::TokenClient::new(&env, &token);
        client.transfer(&payer, &env.current_contract_address(), &amount);
        client.transfer(&seller, &env.current_contract_address(), &bond);

        let record = Order { payer: payer.clone(), seller: seller.clone(), amount, bond, deadline, state: EscrowState::Open };
        set_persistent(&env, &DataKey::Order(order_id), &record);
        env.events().publish(
            (Symbol::new(&env, "order_opened"), order_id),
            (payer, seller, amount, bond, deadline),
        );
        Ok(())
    }

    pub fn settle_order(env: Env, order_id: u64) -> Result<(), Error> {
        let mut record = get_order(&env, order_id)?;
        record.seller.require_auth();
        if record.state != EscrowState::Open {
            return Err(Error::AlreadySettled);
        }
        record.state = EscrowState::Settled;
        set_persistent(&env, &DataKey::Order(order_id), &record);
        let token = Self::token(env.clone());
        payout(&env, &token, &record.seller, record.amount + record.bond);
        env.events().publish((Symbol::new(&env, "order_settled"), order_id), record.amount);
        Ok(())
    }

    pub fn cancel_order(env: Env, order_id: u64) -> Result<(), Error> {
        let mut record = get_order(&env, order_id)?;
        record.seller.require_auth();
        if record.state != EscrowState::Open {
            return Err(Error::AlreadySettled);
        }
        record.state = EscrowState::Cancelled;
        set_persistent(&env, &DataKey::Order(order_id), &record);
        let token = Self::token(env.clone());
        payout(&env, &token, &record.payer, record.amount);
        payout(&env, &token, &record.seller, record.bond);
        env.events().publish((Symbol::new(&env, "order_cancelled"), order_id), record.amount);
        Ok(())
    }

    pub fn refund_order(env: Env, order_id: u64) -> Result<(), Error> {
        let mut record = get_order(&env, order_id)?;
        if record.state != EscrowState::Open {
            return Err(Error::AlreadySettled);
        }
        if env.ledger().timestamp() < record.deadline {
            return Err(Error::DeadlinePassed);
        }
        record.state = EscrowState::Refunded;
        set_persistent(&env, &DataKey::Order(order_id), &record);
        let token = Self::token(env.clone());
        payout(&env, &token, &record.payer, record.amount + record.bond);
        env.events().publish((Symbol::new(&env, "order_refunded"), order_id), record.amount);
        Ok(())
    }

    // ---------------------------------------------------------------------
    // Collect: money that could not be delivered waits under its owner's name
    // ---------------------------------------------------------------------

    pub fn collect(env: Env, owner: Address) -> Result<(), Error> {
        let amount: i128 = env.storage().persistent().get(&DataKey::Pending(owner.clone())).unwrap_or(0);
        if amount <= 0 {
            return Err(Error::NothingToCollect);
        }
        env.storage().persistent().set(&DataKey::Pending(owner.clone()), &0i128);
        let token = Self::token(env.clone());
        token::TokenClient::new(&env, &token).transfer(&env.current_contract_address(), &owner, &amount);
        Ok(())
    }
}

// -------------------------------------------------------------------------
// Internals
// -------------------------------------------------------------------------

fn set_persistent<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey, value: &V) {
    env.storage().persistent().set(key, value);
    env.storage().persistent().extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND);
}

fn get_persistent<V: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey) -> Option<V> {
    env.storage().persistent().get(key)
}

fn get_provider(env: &Env, provider: &Address) -> Result<Provider, Error> {
    env.storage().persistent().get(&DataKey::Provider(provider.clone())).ok_or(Error::ProviderNotFound)
}

fn get_payment(env: &Env, hash: &BytesN<32>) -> Result<Payment, Error> {
    env.storage().persistent().get(&DataKey::Payment(hash.clone())).ok_or(Error::NotFound)
}

fn get_lock(env: &Env, hash: &BytesN<32>) -> Result<Lock, Error> {
    env.storage().persistent().get(&DataKey::Lock(hash.clone())).ok_or(Error::NotFound)
}

fn get_order(env: &Env, order_id: u64) -> Result<Order, Error> {
    env.storage().persistent().get(&DataKey::Order(order_id)).ok_or(Error::NotFound)
}

fn set_persistent_payment(env: &Env, hash: &BytesN<32>, payment: &Payment) {
    set_persistent(env, &DataKey::Payment(hash.clone()), payment);
}

/// Pay `to`, or park the money under `to`'s name if it cannot receive yet
/// (for example a Stellar account without a USDC trustline).
fn payout(env: &Env, token: &Address, to: &Address, amount: i128) {
    if amount <= 0 {
        return;
    }
    let client = token::TokenClient::new(env, token);
    if client.try_transfer(&env.current_contract_address(), to, &amount).is_err() {
        let key = DataKey::Pending(to.clone());
        let prev: i128 = env.storage().persistent().get(&key).unwrap_or(0);
        set_persistent(env, &key, &(prev + amount));
    }
}

fn sha256_bytes(env: &Env, data: &Bytes) -> BytesN<32> {
    let raw: Vec<u8> = data.to_alloc_vec();
    let digest = sha256::sha256(&raw);
    BytesN::from_array(env, &digest)
}

fn sha256_hash(env: &Env, preimage: &BytesN<32>) -> BytesN<32> {
    let digest = sha256::sha256(&preimage.to_array());
    BytesN::from_array(env, &digest)
}

/// Verify a BOLT11 invoice: parse it, recover the signing node key through the
/// host, check it against the `n` field when present, and return the fields.
fn verify_invoice(env: &Env, invoice: &Bytes) -> Result<InvoiceInfo, Error> {
    let raw = invoice.to_alloc_vec();
    let parsed = bolt11::parse(&raw).map_err(|e| match e {
        bolt11::ParseError::BadChecksum => Error::InvoiceBadChecksum,
        _ => Error::InvoiceMalformed,
    })?;
    let recovered = recover_pubkey(env, &parsed)?;
    if let Some(expected) = parsed.node_pubkey {
        if expected != recovered {
            return Err(Error::InvoiceBadSignature);
        }
    }
    let mut description_hash = [0u8; 32];
    let has_description_hash = parsed.description_hash.is_some();
    if let Some(h) = parsed.description_hash {
        description_hash = h;
    }
    Ok(InvoiceInfo {
        payment_hash: BytesN::from_array(env, &parsed.payment_hash),
        msat: parsed.msat.unwrap_or(0),
        node_pubkey: BytesN::from_array(env, &recovered),
        timestamp: parsed.timestamp,
        expiry: parsed.expiry,
        has_description_hash,
        description_hash: BytesN::from_array(env, &description_hash),
    })
}

fn recover_node(env: &Env, invoice: &Bytes) -> Result<BytesN<33>, Error> {
    let raw = invoice.to_alloc_vec();
    let parsed = bolt11::parse(&raw).map_err(|_| Error::InvoiceMalformed)?;
    Ok(BytesN::from_array(env, &recover_pubkey(env, &parsed)?))
}

/// Recover the compressed secp256k1 node pubkey from a parsed invoice.
fn recover_pubkey(env: &Env, parsed: &bolt11::RawInvoice) -> Result<[u8; 33], Error> {
    let mut sig_arr = [0u8; 64];
    sig_arr.copy_from_slice(&parsed.signature[..64]);
    let sig: BytesN<64> = BytesN::from_array(env, &sig_arr);
    let recid = parsed.signature[64] as u32;
    let message = Bytes::from_slice(env, &parsed.message);
    let digest = env.crypto().sha256(&message);
    let recovered = env.crypto().secp256k1_recover(&digest, &sig, recid);
    let mut bytes = [0u8; 65];
    recovered.copy_into_slice(&mut bytes);
    if bytes[0] != 0x04 {
        return Err(Error::InvoiceBadSignature);
    }
    let mut out = [0u8; 33];
    out[0] = if bytes[64] & 1 == 1 { 0x03 } else { 0x02 };
    out[1..33].copy_from_slice(&bytes[1..33]);
    Ok(out)
}

/// Parse `skyjar:v1:<receiver>:<msat_per_usdc>` from UTF-8 terms bytes.
fn parse_terms(env: &Env, terms: &Bytes) -> Result<(Address, u64), Error> {
    let raw = terms.to_alloc_vec();
    let text = core::str::from_utf8(&raw).map_err(|_| Error::TermsMalformed)?;
    let mut parts = text.split(':');
    if parts.next() != Some("skyjar") || parts.next() != Some("v1") {
        return Err(Error::TermsMalformed);
    }
    let addr_str = parts.next().ok_or(Error::TermsMalformed)?;
    let rate_str = parts.next().ok_or(Error::TermsMalformed)?;
    if parts.next().is_some() {
        return Err(Error::TermsMalformed);
    }
    let addr = Address::from_string(&soroban_sdk::String::from_str(env, addr_str));
    let rate: u64 = rate_str.parse().map_err(|_| Error::TermsMalformed)?;
    if rate == 0 {
        return Err(Error::TermsMalformed);
    }
    Ok((addr, rate))
}
