use soroban_sdk::{contracttype, Address, BytesN};

/// Lifecycle of an escrowed Lightning payment (money out) or a seller order.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum EscrowState {
    Open = 0,
    Settled = 1,
    Cancelled = 2,
    Refunded = 3,
}

/// Lifecycle of a USDC lock backing a held Lightning payment (money in, locked).
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum LockState {
    Open = 0,
    Claimed = 1,
    Returned = 2,
}

/// A registered swap provider: an operator that runs a Lightning node and a
/// Stellar account, and puts USDC on deposit to back instant payments.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Provider {
    /// Compressed secp256k1 pubkey of the provider's Lightning node.
    pub node_pubkey: BytesN<33>,
    /// USDC held by the contract on the provider's behalf, used to back
    /// instant deliveries and `claim_unpaid` clawbacks.
    pub deposit: i128,
    /// Ledger timestamp after which `withdraw` is allowed (0 = not leaving).
    pub leave_after: u64,
}

/// Money out: the payer's USDC + the provider's bond, held until the provider
/// reveals the preimage of `payment_hash` (or the deadline passes).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Payment {
    pub payer: Address,
    pub provider: Address,
    /// USDC the provider receives on claim.
    pub amount: i128,
    /// USDC the provider staked and forfeits if it stalls or cheats.
    pub bond: i128,
    /// Invoice amount in millisatoshis.
    pub msat: u64,
    pub deadline: u64,
    pub state: EscrowState,
}

/// Money in, locked: USDC reserved for `receiver` until anyone reveals the
/// preimage of `hash`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Lock {
    pub provider: Address,
    pub receiver: Address,
    pub amount: i128,
    pub deadline: u64,
    pub state: LockState,
}

/// Money in, instant: record that a provider has paid a receiver for a
/// Lightning payment, so the same receipt cannot be claimed against its deposit.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Delivery {
    pub provider: Address,
    pub receiver: Address,
    pub amount: i128,
}

/// Generic escrow for goods that can fail to arrive (airtime, data, anything
/// a seller settles off-chain).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Order {
    pub payer: Address,
    pub seller: Address,
    pub amount: i128,
    pub bond: i128,
    pub deadline: u64,
    pub state: EscrowState,
}

/// What `parse_invoice` returns: the parts of a BOLT11 invoice the contract
/// understands. `node_pubkey` is recovered from the signature itself.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoiceInfo {
    pub payment_hash: BytesN<32>,
    /// Amount in millisatoshis. 0 when the invoice has no amount.
    pub msat: u64,
    /// Compressed pubkey of the node that signed the invoice.
    pub node_pubkey: BytesN<33>,
    /// Unix timestamp the invoice was created.
    pub timestamp: u64,
    /// Seconds after `timestamp` the invoice expires.
    pub expiry: u64,
    /// True when the invoice commits to a description hash (`h` field).
    pub has_description_hash: bool,
    /// Description hash, if present, else zeroes.
    pub description_hash: BytesN<32>,
}
