//! Events. Each one starts with the hash, id, order or account to look it up by.

use soroban_sdk::{contractevent, Address, BytesN};

#[contractevent]
pub struct ProviderJoined {
    #[topic]
    pub provider: Address,
    pub node_pubkey: BytesN<33>,
    pub deposit: i128,
}

#[contractevent]
pub struct ProviderToppedUp {
    #[topic]
    pub provider: Address,
    pub amount: i128,
}

#[contractevent]
pub struct ProviderLeaving {
    #[topic]
    pub provider: Address,
    pub leave_after: u64,
}

#[contractevent]
pub struct ProviderWithdrew {
    #[topic]
    pub provider: Address,
    pub amount: i128,
}

#[contractevent]
pub struct PaymentOpened {
    #[topic]
    pub payment_hash: BytesN<32>,
    pub payer: Address,
    pub provider: Address,
    pub amount: i128,
    pub bond: i128,
    pub deadline: u64,
}

/// `preimage` is the receipt: the same 32 bytes settled the Lightning payment.
#[contractevent]
pub struct PaymentSettled {
    #[topic]
    pub payment_hash: BytesN<32>,
    pub preimage: BytesN<32>,
    pub provider: Address,
    pub amount: i128,
}

#[contractevent]
pub struct PaymentCancelled {
    #[topic]
    pub payment_hash: BytesN<32>,
    pub payer: Address,
    pub amount: i128,
}

#[contractevent]
pub struct PaymentRefunded {
    #[topic]
    pub payment_hash: BytesN<32>,
    pub payer: Address,
    pub amount: i128,
    pub bond: i128,
}

#[contractevent]
pub struct LockOpened {
    #[topic]
    pub hash: BytesN<32>,
    pub funder: Address,
    pub receiver: Address,
    pub amount: i128,
    pub deadline: u64,
}

#[contractevent]
pub struct LockClaimed {
    #[topic]
    pub hash: BytesN<32>,
    pub preimage: BytesN<32>,
    pub receiver: Address,
    pub amount: i128,
}

#[contractevent]
pub struct LockReturned {
    #[topic]
    pub hash: BytesN<32>,
    pub funder: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Delivered {
    #[topic]
    pub invoice_id: BytesN<32>,
    pub provider: Address,
    pub receiver: Address,
    pub amount: i128,
}

/// A provider took a Lightning payment without paying the receiver, and its
/// deposit paid instead.
#[contractevent]
pub struct UnpaidClaimed {
    #[topic]
    pub payment_hash: BytesN<32>,
    pub provider: Address,
    pub receiver: Address,
    /// What the receiver was still owed.
    pub missing: i128,
    /// What the deposit paid, penalty included.
    pub paid: i128,
}

#[contractevent]
pub struct OrderOpened {
    #[topic]
    pub order_id: u64,
    pub payer: Address,
    pub seller: Address,
    pub amount: i128,
    pub bond: i128,
    pub deadline: u64,
}

#[contractevent]
pub struct OrderSettled {
    #[topic]
    pub order_id: u64,
    pub amount: i128,
}

#[contractevent]
pub struct OrderCancelled {
    #[topic]
    pub order_id: u64,
    pub amount: i128,
}

#[contractevent]
pub struct OrderRefunded {
    #[topic]
    pub order_id: u64,
    pub amount: i128,
    pub bond: i128,
}
