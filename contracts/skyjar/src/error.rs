use soroban_sdk::contracterror;

/// Why a call was refused.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    // Any call.
    InvalidAmount = 1,
    NotFound = 2,
    AlreadySettled = 3,
    /// The deadline is less than a minute away.
    DeadlineTooSoon = 4,
    /// Only allowed before the deadline.
    DeadlinePassed = 5,
    /// Only allowed after the deadline, or after a provider's notice.
    TooEarly = 6,
    NothingToCollect = 7,
    /// The deadline is more than a month away.
    DeadlineTooFar = 8,

    // Invoices.
    InvoiceMalformed = 20,
    InvoiceBadChecksum = 21,
    InvoiceBadSignature = 22,
    InvoiceNoAmount = 23,
    InvoiceExpired = 24,

    // Payments, locks, deliveries and orders.
    DuplicatePayment = 30,
    DuplicateLock = 31,
    DuplicateOrder = 32,
    AlreadyDelivered = 33,
    PreimageMismatch = 34,
    /// The terms are not in the format the contract reads.
    TermsMalformed = 35,
    /// The terms are not the ones this invoice, or this contract, was signed for.
    TermsMismatch = 36,

    // Providers.
    ProviderExists = 40,
    ProviderNotFound = 41,
    NodeKeyInUse = 42,
    /// The node did not sign for this provider.
    BadNodeProof = 43,
    InsufficientDeposit = 44,
}
