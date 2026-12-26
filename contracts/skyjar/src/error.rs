use soroban_sdk::contracterror;

/// Every failure mode of the Skyjar contract. Kept small and explicit so that
/// a provider (or an auditor) can tell exactly why a call was refused.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    // --- generic -----------------------------------------------------------
    NotAuthorized = 1,
    InvalidAmount = 2,
    DeadlineTooSoon = 3,
    DeadlinePassed = 4,
    NotFound = 5,
    AlreadySettled = 6,
    InsufficientDeposit = 7,
    NoticeNotServed = 8,
    NothingToCollect = 9,

    // --- invoices ----------------------------------------------------------
    InvoiceMalformed = 20,
    InvoiceBadChecksum = 21,
    InvoiceBadSignature = 22,
    InvoiceNoAmount = 23,
    InvoiceExpired = 24,
    InvoiceWrongPayee = 25,
    InvoiceDescriptionMismatch = 26,

    // --- payments / locks --------------------------------------------------
    PreimageMismatch = 30,
    DuplicatePayment = 31,
    DuplicateLock = 32,
    AlreadyDelivered = 33,
    TermsMalformed = 34,
    WrongReceiver = 35,

    // --- providers ---------------------------------------------------------
    ProviderExists = 40,
    ProviderNotFound = 41,
    NodeKeyInUse = 42,
    BadNodeKey = 43,
}
