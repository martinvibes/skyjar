//! Skyjar: USDC on Stellar, joined to Bitcoin Lightning.
//!
//! A Lightning payment is settled by revealing a 32-byte secret whose sha256 is
//! on the invoice. Soroban can check that same hash, so one secret can release
//! money on both networks. Providers do the crossing, and this contract makes
//! sure they cannot profit by stopping halfway.
//!
//! There is no admin and no upgrade: nobody can change these rules or move
//! money outside them.
#![no_std]
extern crate alloc;

mod bolt11;
mod error;
mod events;
mod invoice;
mod storage;
mod terms;
mod types;

#[cfg(test)]
mod test;

use soroban_sdk::{contract, contractimpl, contractmeta, token::TokenClient, Address, Bytes, BytesN, Env};

pub use crate::error::Error;
pub use crate::types::{Delivery, EscrowState, InvoiceInfo, Lock, LockState, Order, Payment, Provider};

use crate::storage::{exists, load, remove, renew, save, Key};
use crate::terms::Promise;

// Where this was built from, for anyone comparing the code on Stellar with its source (SEP-55).
contractmeta!(key = "source_repo", val = "github:martinvibes/skyjar");

/// A deadline must be at least this many seconds away.
const MIN_DEADLINE_GAP: u64 = 60;
/// And at most this many, so that no money is ever held for longer than a month.
const MAX_DEADLINE_GAP: u64 = 30 * 24 * 3600;
/// Stroops in one USDC.
const USDC: i128 = 10_000_000;
/// A provider that takes a payment without paying the receiver owes 1/10 more.
const PENALTY_DIVISOR: i128 = 10;

#[contract]
pub struct Skyjar;

#[contractimpl]
impl Skyjar {
    /// `token` is the USDC contract. `notice_period` is how long, in seconds, a
    /// provider's deposit stays after it says it is leaving.
    pub fn __constructor(env: Env, token: Address, notice_period: u64) {
        let instance = env.storage().instance();
        instance.set(&Key::Token, &token);
        instance.set(&Key::NoticePeriod, &notice_period);
    }

    // --- Read ------------------------------------------------------------

    pub fn token(env: Env) -> Address {
        usdc_address(&env)
    }

    pub fn notice_period(env: Env) -> u64 {
        env.storage().instance().get(&Key::NoticePeriod).expect("set by the constructor")
    }

    /// Check a Lightning invoice and return what it says and which node signed it.
    pub fn parse_invoice(env: Env, invoice: Bytes) -> Result<InvoiceInfo, Error> {
        invoice::verify(&env, &invoice)
    }

    pub fn get_provider(env: Env, provider: Address) -> Option<Provider> {
        load(&env, &Key::Provider(provider))
    }

    /// The provider that answers for a Lightning node.
    pub fn provider_of(env: Env, node_pubkey: BytesN<33>) -> Option<Address> {
        load(&env, &Key::ProviderByNode(node_pubkey))
    }

    pub fn get_payment(env: Env, provider: Address, payment_hash: BytesN<32>) -> Option<Payment> {
        load(&env, &Key::Payment(provider, payment_hash))
    }

    /// The secret behind a payment hash, once somebody has shown it here.
    pub fn get_receipt(env: Env, payment_hash: BytesN<32>) -> Option<BytesN<32>> {
        load(&env, &Key::Receipt(payment_hash))
    }

    pub fn get_lock(env: Env, funder: Address, hash: BytesN<32>) -> Option<Lock> {
        load(&env, &Key::Lock(funder, hash))
    }

    /// What was delivered for an invoice, by the node that signed it. The id is
    /// the one `parse_invoice` gives.
    pub fn get_delivery(env: Env, node_pubkey: BytesN<33>, invoice_id: BytesN<32>) -> Option<Delivery> {
        load(&env, &Key::Delivery(node_pubkey, invoice_id))
    }

    pub fn get_order(env: Env, seller: Address, order_id: u64) -> Option<Order> {
        load(&env, &Key::Order(seller, order_id))
    }

    /// USDC waiting for `owner` to `collect` it.
    pub fn pending(env: Env, owner: Address) -> i128 {
        load(&env, &Key::Pending(owner)).unwrap_or(0)
    }

    // --- Providers -------------------------------------------------------

    /// Become a provider. `node_proof` is an invoice from the provider's own
    /// Lightning node whose description hash is the sha256 of
    /// `skyjar:join:<this contract>:<provider>`, so nobody can claim a node
    /// they do not run. Returns the node's public key.
    pub fn join(env: Env, provider: Address, node_proof: Bytes, deposit: i128) -> Result<BytesN<33>, Error> {
        provider.require_auth();
        require_positive(deposit)?;
        let info = invoice::verify(&env, &node_proof)?;
        if info.description_hash != Some(sha256(&env, &terms::join_message(&env, &provider))) {
            return Err(Error::BadNodeProof);
        }
        let node_pubkey = info.node_pubkey;
        let (by_address, by_node) = (Key::Provider(provider.clone()), Key::ProviderByNode(node_pubkey.clone()));
        if exists(&env, &by_address) {
            return Err(Error::ProviderExists);
        }
        if exists(&env, &by_node) {
            return Err(Error::NodeKeyInUse);
        }

        save(&env, &by_address, &Provider { node_pubkey: node_pubkey.clone(), deposit, leave_after: 0 });
        save(&env, &by_node, &provider);
        take(&env, &provider, deposit);
        events::ProviderJoined { provider, node_pubkey: node_pubkey.clone(), deposit }.publish(&env);
        Ok(node_pubkey)
    }

    /// Add to the deposit. This takes back an earlier `leave`, so that a notice
    /// from long ago is not a door that stays open.
    pub fn top_up(env: Env, provider: Address, amount: i128) -> Result<(), Error> {
        provider.require_auth();
        require_positive(amount)?;
        let mut record = find_provider(&env, &provider)?;
        record.deposit += amount;
        record.leave_after = 0;
        save(&env, &Key::Provider(provider.clone()), &record);
        take(&env, &provider, amount);
        events::ProviderToppedUp { provider, amount }.publish(&env);
        Ok(())
    }

    /// Give notice. The deposit keeps answering for the provider until the
    /// notice runs out, and wallets can see that it is leaving.
    pub fn leave(env: Env, provider: Address) -> Result<(), Error> {
        provider.require_auth();
        let mut record = find_provider(&env, &provider)?;
        record.leave_after = env.ledger().timestamp() + Self::notice_period(env.clone());
        save(&env, &Key::Provider(provider.clone()), &record);
        events::ProviderLeaving { provider, leave_after: record.leave_after }.publish(&env);
        Ok(())
    }

    /// Take the deposit back after the notice. Taking all of it removes the provider.
    pub fn withdraw(env: Env, provider: Address, amount: i128) -> Result<(), Error> {
        provider.require_auth();
        require_positive(amount)?;
        let mut record = find_provider(&env, &provider)?;
        if record.leave_after == 0 || env.ledger().timestamp() < record.leave_after {
            return Err(Error::TooEarly);
        }
        if amount > record.deposit {
            return Err(Error::InsufficientDeposit);
        }
        record.deposit -= amount;
        if record.deposit == 0 {
            remove(&env, &Key::Provider(provider.clone()));
            remove(&env, &Key::ProviderByNode(record.node_pubkey));
        } else {
            save(&env, &Key::Provider(provider.clone()), &record);
        }
        give(&env, &provider, amount);
        events::ProviderWithdrew { provider, amount }.publish(&env);
        Ok(())
    }

    // --- Money out: USDC pays a Lightning invoice --------------------------

    /// Hold the payer's USDC and the provider's bond until the provider shows
    /// it paid `invoice`. Both sign, so both agree on the price and deadline.
    ///
    /// The invoice can come from any Lightning node. The only way for the
    /// provider to earn `amount` is to learn that invoice's secret, and the way
    /// to learn it is to pay. Returns the payment hash.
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
        require_positive(amount)?;
        require_positive(bond)?;
        require_time_to_act(&env, deadline)?;
        find_provider(&env, &provider)?;

        let info = invoice::verify(&env, &invoice)?;
        if info.msat == 0 {
            return Err(Error::InvoiceNoAmount);
        }
        if info.timestamp.saturating_add(info.expiry) <= env.ledger().timestamp() {
            return Err(Error::InvoiceExpired);
        }
        let payment_hash = info.payment_hash;
        // Once the secret is out, a provider could earn the USDC without paying anyone.
        if exists(&env, &Key::Receipt(payment_hash.clone())) {
            return Err(Error::DuplicatePayment);
        }
        let key = Key::Payment(provider.clone(), payment_hash.clone());
        if let Some(Payment { state: EscrowState::Open | EscrowState::Settled, .. }) = load(&env, &key) {
            return Err(Error::DuplicatePayment);
        }

        let payment = Payment { payer, provider, amount, bond, msat: info.msat, deadline, state: EscrowState::Open };
        save(&env, &key, &payment);
        take(&env, &payment.payer, amount);
        take(&env, &payment.provider, bond);
        events::PaymentOpened {
            payment_hash: payment_hash.clone(),
            payer: payment.payer,
            provider: payment.provider,
            amount,
            bond,
            deadline,
        }
        .publish(&env);
        Ok(payment_hash)
    }

    /// Show the secret that paying the invoice revealed. The provider gets the
    /// USDC and its bond back. The secret stays on Stellar as the receipt.
    pub fn claim(env: Env, provider: Address, preimage: BytesN<32>) -> Result<(), Error> {
        let payment_hash = keep_receipt(&env, &preimage);
        let payment = close_payment(&env, &provider, &payment_hash, EscrowState::Settled)?;
        give(&env, &provider, payment.amount + payment.bond);
        events::PaymentSettled { payment_hash, preimage, provider, amount: payment.amount }.publish(&env);
        Ok(())
    }

    /// The provider could not pay the invoice: refund the payer now. The same
    /// invoice can be tried again. After the deadline there is only the refund,
    /// so a provider cannot stall for days and then keep its bond.
    pub fn cancel_payment(env: Env, provider: Address, payment_hash: BytesN<32>) -> Result<(), Error> {
        provider.require_auth();
        require_before_deadline(&env, find_payment(&env, &provider, &payment_hash)?.deadline)?;
        let payment = close_payment(&env, &provider, &payment_hash, EscrowState::Cancelled)?;
        give(&env, &payment.payer, payment.amount);
        give(&env, &provider, payment.bond);
        events::PaymentCancelled { payment_hash, payer: payment.payer, amount: payment.amount }.publish(&env);
        Ok(())
    }

    /// The deadline passed with no receipt: the payer gets the USDC back and
    /// the provider's bond too. Anyone can call this.
    pub fn refund_payment(env: Env, provider: Address, payment_hash: BytesN<32>) -> Result<(), Error> {
        require_deadline_passed(&env, find_payment(&env, &provider, &payment_hash)?.deadline)?;
        let payment = close_payment(&env, &provider, &payment_hash, EscrowState::Refunded)?;
        give(&env, &payment.payer, payment.amount + payment.bond);
        events::PaymentRefunded { payment_hash, payer: payment.payer, amount: payment.amount, bond: payment.bond }
            .publish(&env);
        Ok(())
    }

    // --- Money in, locked: the USDC is there before anyone pays --------------

    /// Hold `funder`'s USDC for `receiver` until the secret behind `hash` is
    /// shown. A provider does this before it hands out an invoice with the same
    /// hash. Whoever pays that invoice learns the secret, so the provider can
    /// only take the Lightning money if the receiver can take the USDC.
    pub fn lock(
        env: Env,
        funder: Address,
        receiver: Address,
        amount: i128,
        hash: BytesN<32>,
        deadline: u64,
    ) -> Result<(), Error> {
        funder.require_auth();
        require_positive(amount)?;
        require_time_to_act(&env, deadline)?;
        let key = Key::Lock(funder.clone(), hash.clone());
        if exists(&env, &key) {
            return Err(Error::DuplicateLock);
        }
        save(&env, &key, &Lock { receiver: receiver.clone(), amount, deadline, state: LockState::Open });
        take(&env, &funder, amount);
        events::LockOpened { hash, funder, receiver, amount, deadline }.publish(&env);
        Ok(())
    }

    /// Show the secret and the receiver is paid. Anyone can send this, but only
    /// before the deadline: after it, the funder has to be able to count on the
    /// money coming back.
    pub fn claim_lock(env: Env, funder: Address, preimage: BytesN<32>) -> Result<(), Error> {
        let hash = keep_receipt(&env, &preimage);
        let key = Key::Lock(funder, hash.clone());
        let mut lock = open_lock(&env, &key)?;
        require_before_deadline(&env, lock.deadline)?;
        lock.state = LockState::Claimed;
        save(&env, &key, &lock);
        give(&env, &lock.receiver, lock.amount);
        events::LockClaimed { hash, preimage, receiver: lock.receiver, amount: lock.amount }.publish(&env);
        Ok(())
    }

    /// The deadline passed: the USDC goes back to whoever locked it.
    pub fn return_lock(env: Env, funder: Address, hash: BytesN<32>) -> Result<(), Error> {
        let key = Key::Lock(funder.clone(), hash.clone());
        let mut lock = open_lock(&env, &key)?;
        require_deadline_passed(&env, lock.deadline)?;
        lock.state = LockState::Returned;
        save(&env, &key, &lock);
        give(&env, &funder, lock.amount);
        events::LockReturned { hash, funder, amount: lock.amount }.publish(&env);
        Ok(())
    }

    // --- Money in, instant: the receiver can be offline --------------------

    /// Pay `receiver` for a Lightning payment, and record it under the invoice
    /// it was for. The USDC comes from the provider's own balance and never from
    /// its deposit. `invoice_id` is what `parse_invoice` gives.
    ///
    /// A provider delivers while the Lightning payment is still held, and only
    /// then reveals the secret. That way a receipt for an unpaid receiver can
    /// only exist if the provider cheated.
    pub fn deliver(
        env: Env,
        provider: Address,
        invoice_id: BytesN<32>,
        receiver: Address,
        amount: i128,
    ) -> Result<(), Error> {
        provider.require_auth();
        require_positive(amount)?;
        let key = Key::Delivery(find_provider(&env, &provider)?.node_pubkey, invoice_id.clone());
        if exists(&env, &key) {
            return Err(Error::AlreadyDelivered);
        }
        save(&env, &key, &Delivery { receiver: receiver.clone(), amount });
        take(&env, &provider, amount);
        give(&env, &receiver, amount);
        events::Delivered { invoice_id, provider, receiver, amount }.publish(&env);
        Ok(())
    }

    /// Catch a provider that kept a payment. The invoice says what it promised,
    /// the secret proves it was paid, and the delivery record says what the
    /// receiver got. The deposit pays whatever is missing, plus a tenth. Anyone
    /// can call this. Returns what was paid.
    pub fn claim_unpaid(env: Env, invoice: Bytes, preimage: BytesN<32>, terms: Bytes) -> Result<i128, Error> {
        let info = invoice::verify(&env, &invoice)?;
        let payment_hash = keep_receipt(&env, &preimage);
        if payment_hash != info.payment_hash {
            return Err(Error::PreimageMismatch);
        }
        if info.description_hash != Some(sha256(&env, &terms)) {
            return Err(Error::TermsMismatch);
        }
        let promise = Promise::read(&env, &terms)?;
        if promise.contract != env.current_contract_address() {
            return Err(Error::TermsMismatch);
        }
        if info.msat == 0 {
            return Err(Error::InvoiceNoAmount);
        }
        let by_node = Key::ProviderByNode(info.node_pubkey.clone());
        let provider: Address = load(&env, &by_node).ok_or(Error::ProviderNotFound)?;
        let mut record = find_provider(&env, &provider)?;

        let owed = i128::from(info.msat) * USDC / i128::from(promise.msat_per_usdc);
        let key = Key::Delivery(info.node_pubkey, info.id);
        let delivered = match load::<Delivery>(&env, &key) {
            Some(delivery) if delivery.receiver == promise.receiver => delivery.amount,
            _ => 0,
        };
        let missing = owed - delivered;
        if missing <= 0 {
            return Err(Error::AlreadyDelivered);
        }
        // A deposit that is too small pays what it has, and the rest stays owed.
        let paid = (missing + missing / PENALTY_DIVISOR).min(record.deposit);
        require_positive(paid).map_err(|_| Error::InsufficientDeposit)?;

        record.deposit -= paid;
        save(&env, &Key::Provider(provider.clone()), &record);
        let receiver = promise.receiver;
        save(&env, &key, &Delivery { receiver: receiver.clone(), amount: delivered + paid.min(missing) });
        give(&env, &receiver, paid);
        events::UnpaidClaimed { payment_hash, provider, receiver, missing, paid }.publish(&env);
        Ok(paid)
    }

    // --- Orders: anything that can fail to arrive ---------------------------

    /// Hold the payer's USDC and the seller's bond until the seller delivers
    /// something off-chain, such as airtime.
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
        require_positive(amount)?;
        require_positive(bond)?;
        require_time_to_act(&env, deadline)?;
        let key = Key::Order(seller.clone(), order_id);
        if exists(&env, &key) {
            return Err(Error::DuplicateOrder);
        }
        let order = Order { payer, seller, amount, bond, deadline, state: EscrowState::Open };
        save(&env, &key, &order);
        take(&env, &order.payer, amount);
        take(&env, &order.seller, bond);
        events::OrderOpened { order_id, payer: order.payer, seller: order.seller, amount, bond, deadline }
            .publish(&env);
        Ok(())
    }

    /// The seller delivered: it gets the USDC and its bond back.
    pub fn settle_order(env: Env, seller: Address, order_id: u64) -> Result<(), Error> {
        seller.require_auth();
        let order = close_order(&env, &seller, order_id, EscrowState::Settled)?;
        give(&env, &seller, order.amount + order.bond);
        events::OrderSettled { order_id, amount: order.amount }.publish(&env);
        Ok(())
    }

    /// The seller could not deliver: refund the payer now. Only before the
    /// deadline, like `cancel_payment`.
    pub fn cancel_order(env: Env, seller: Address, order_id: u64) -> Result<(), Error> {
        seller.require_auth();
        require_before_deadline(&env, find_order(&env, &seller, order_id)?.deadline)?;
        let order = close_order(&env, &seller, order_id, EscrowState::Cancelled)?;
        give(&env, &order.payer, order.amount);
        give(&env, &seller, order.bond);
        events::OrderCancelled { order_id, amount: order.amount }.publish(&env);
        Ok(())
    }

    /// The deadline passed: the payer gets the USDC back and the bond too.
    /// Anyone can call this.
    pub fn refund_order(env: Env, seller: Address, order_id: u64) -> Result<(), Error> {
        require_deadline_passed(&env, find_order(&env, &seller, order_id)?.deadline)?;
        let order = close_order(&env, &seller, order_id, EscrowState::Refunded)?;
        give(&env, &order.payer, order.amount + order.bond);
        events::OrderRefunded { order_id, amount: order.amount, bond: order.bond }.publish(&env);
        Ok(())
    }

    // --- Collect -----------------------------------------------------------

    /// Take USDC that could not be sent earlier, for example because the
    /// account had no USDC trustline yet. Anyone can call this for `owner`.
    pub fn collect(env: Env, owner: Address) -> Result<(), Error> {
        let key = Key::Pending(owner.clone());
        let amount: i128 = load(&env, &key).unwrap_or(0);
        require_positive(amount).map_err(|_| Error::NothingToCollect)?;
        remove(&env, &key);
        usdc(&env).transfer(&env.current_contract_address(), &owner, &amount);
        Ok(())
    }
}

// --- Rules -----------------------------------------------------------------

fn require_positive(amount: i128) -> Result<(), Error> {
    if amount > 0 {
        Ok(())
    } else {
        Err(Error::InvalidAmount)
    }
}

fn require_time_to_act(env: &Env, deadline: u64) -> Result<(), Error> {
    let now = env.ledger().timestamp();
    if deadline < now + MIN_DEADLINE_GAP {
        Err(Error::DeadlineTooSoon)
    } else if deadline > now + MAX_DEADLINE_GAP {
        Err(Error::DeadlineTooFar)
    } else {
        Ok(())
    }
}

fn require_before_deadline(env: &Env, deadline: u64) -> Result<(), Error> {
    if env.ledger().timestamp() < deadline {
        Ok(())
    } else {
        Err(Error::DeadlinePassed)
    }
}

fn require_deadline_passed(env: &Env, deadline: u64) -> Result<(), Error> {
    if env.ledger().timestamp() >= deadline {
        Ok(())
    } else {
        Err(Error::TooEarly)
    }
}

// --- Records ---------------------------------------------------------------

fn find_provider(env: &Env, provider: &Address) -> Result<Provider, Error> {
    let key = Key::Provider(provider.clone());
    let record: Provider = load(env, &key).ok_or(Error::ProviderNotFound)?;
    renew(env, &key);
    renew(env, &Key::ProviderByNode(record.node_pubkey.clone()));
    Ok(record)
}

/// Write down a secret that is public from now on. Returns its hash.
fn keep_receipt(env: &Env, preimage: &BytesN<32>) -> BytesN<32> {
    let payment_hash = sha256(env, preimage.as_ref());
    save(env, &Key::Receipt(payment_hash.clone()), preimage);
    payment_hash
}

fn find_payment(env: &Env, provider: &Address, payment_hash: &BytesN<32>) -> Result<Payment, Error> {
    load(env, &Key::Payment(provider.clone(), payment_hash.clone())).ok_or(Error::NotFound)
}

/// Move an open payment to its final state. Nothing can close it twice.
fn close_payment(
    env: &Env,
    provider: &Address,
    payment_hash: &BytesN<32>,
    state: EscrowState,
) -> Result<Payment, Error> {
    let mut payment = find_payment(env, provider, payment_hash)?;
    if payment.state != EscrowState::Open {
        return Err(Error::AlreadySettled);
    }
    payment.state = state;
    save(env, &Key::Payment(provider.clone(), payment_hash.clone()), &payment);
    Ok(payment)
}

fn open_lock(env: &Env, key: &Key) -> Result<Lock, Error> {
    let lock: Lock = load(env, key).ok_or(Error::NotFound)?;
    if lock.state == LockState::Open {
        Ok(lock)
    } else {
        Err(Error::AlreadySettled)
    }
}

fn find_order(env: &Env, seller: &Address, order_id: u64) -> Result<Order, Error> {
    load(env, &Key::Order(seller.clone(), order_id)).ok_or(Error::NotFound)
}

/// Move an open order to its final state. Nothing can close it twice.
fn close_order(env: &Env, seller: &Address, order_id: u64, state: EscrowState) -> Result<Order, Error> {
    let mut order = find_order(env, seller, order_id)?;
    if order.state != EscrowState::Open {
        return Err(Error::AlreadySettled);
    }
    order.state = state;
    save(env, &Key::Order(seller.clone(), order_id), &order);
    Ok(order)
}

// --- Money -----------------------------------------------------------------

fn usdc_address(env: &Env) -> Address {
    env.storage().instance().get(&Key::Token).expect("set by the constructor")
}

fn usdc(env: &Env) -> TokenClient<'_> {
    TokenClient::new(env, &usdc_address(env))
}

/// Bring USDC into the contract.
fn take(env: &Env, from: &Address, amount: i128) {
    usdc(env).transfer(from, env.current_contract_address(), &amount);
}

/// Send USDC out. If `to` cannot receive it, the money waits under its name for
/// `collect`, so one broken account never blocks anyone else's settlement.
fn give(env: &Env, to: &Address, amount: i128) {
    let sent = usdc(env).try_transfer(&env.current_contract_address(), to, &amount);
    if !matches!(sent, Ok(Ok(()))) {
        let key = Key::Pending(to.clone());
        let waiting: i128 = load(env, &key).unwrap_or(0);
        save(env, &key, &(waiting + amount));
    }
}

fn sha256(env: &Env, data: &Bytes) -> BytesN<32> {
    env.crypto().sha256(data).into()
}
