use soroban_sdk::{contracttype, Address, BytesN};

/// Life of a payment or an order: money held while something happens elsewhere.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum EscrowState {
    Open = 0,
    /// Done: the provider or seller was paid.
    Settled = 1,
    /// Given up by the provider or seller: the payer was refunded.
    Cancelled = 2,
    /// Timed out: the payer took back the money and the bond.
    Refunded = 3,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum LockState {
    Open = 0,
    Claimed = 1,
    Returned = 2,
}

/// Someone who runs a Lightning node and moves money between the two networks.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Provider {
    /// Compressed public key of the Lightning node, proven when joining.
    pub node_pubkey: BytesN<33>,
    /// USDC that answers for the provider's promises. It leaves through
    /// `claim_unpaid`, or through `withdraw` after a notice.
    pub deposit: i128,
    /// When `withdraw` opens. 0 means the provider is not leaving.
    pub leave_after: u64,
}

/// Money out: USDC held until the provider shows it paid the invoice.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Payment {
    pub payer: Address,
    pub provider: Address,
    /// What the provider earns by paying the invoice, fee included.
    pub amount: i128,
    /// What the provider loses to the payer if the deadline passes.
    pub bond: i128,
    /// Invoice amount in thousandths of a satoshi.
    pub msat: u64,
    pub deadline: u64,
    pub state: EscrowState,
}

/// Money in, locked: USDC that goes to `receiver` when the secret is shown.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Lock {
    pub receiver: Address,
    pub amount: i128,
    pub deadline: u64,
    pub state: LockState,
}

/// Money in, instant: what a provider has already paid for a Lightning payment.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Delivery {
    pub receiver: Address,
    pub amount: i128,
}

/// USDC held for anything that can fail to arrive, such as airtime.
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

/// The parts of a Lightning invoice the contract relies on.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoiceInfo {
    /// The sha256 that the node signed. No two invoices share it, even if they
    /// have the same payment hash.
    pub id: BytesN<32>,
    pub payment_hash: BytesN<32>,
    /// Thousandths of a satoshi. 0 when the invoice leaves the amount open.
    pub msat: u64,
    /// The node that signed the invoice, recovered from the signature.
    pub node_pubkey: BytesN<33>,
    pub timestamp: u64,
    /// Seconds after `timestamp` until the invoice expires.
    pub expiry: u64,
    pub description_hash: Option<BytesN<32>>,
}
