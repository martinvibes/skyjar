//! What a provider signs, beyond the invoice itself.
//!
//! An invoice carries the sha256 of its description. For money coming in, that
//! description is LNURL metadata: a JSON list of `[kind, value]` pairs that any
//! Lightning wallet can check. The last pair is the provider's promise:
//!
//! ```json
//! [["text/plain","Pay ada on Skyjar"],["application/skyjar","v1:<contract>:<receiver>:<msat per USDC>"]]
//! ```
//!
//! The promise has to be last. The pairs before it can hold text that people
//! typed, and JSON escapes their quotes, so nothing they type reads as a promise.

use soroban_sdk::{Address, Bytes, Env};

use crate::error::Error;

const OPENING: &str = "[\"application/skyjar\",\"v1:";
const CLOSING: &str = "\"]]";

/// "Whoever pays this invoice, `receiver` gets USDC at this rate."
pub struct Promise {
    /// The Skyjar contract that enforces it, so one receipt cannot be used on two.
    pub contract: Address,
    pub receiver: Address,
    pub msat_per_usdc: u64,
}

impl Promise {
    pub fn read(env: &Env, terms: &Bytes) -> Result<Self, Error> {
        let raw = terms.to_alloc_vec();
        let text = core::str::from_utf8(&raw).map_err(|_| Error::TermsMalformed)?;
        Self::parse(env, text).ok_or(Error::TermsMalformed)
    }

    fn parse(env: &Env, text: &str) -> Option<Self> {
        let (_, promise) = text.strip_suffix(CLOSING)?.rsplit_once(OPENING)?;
        let mut parts = promise.split(':');
        let contract = address(env, parts.next()?)?;
        let receiver = address(env, parts.next()?)?;
        let msat_per_usdc = parts.next()?.parse().ok().filter(|rate| *rate > 0)?;
        parts.next().is_none().then_some(Self { contract, receiver, msat_per_usdc })
    }
}

fn address(env: &Env, text: &str) -> Option<Address> {
    (text.len() == 56).then(|| Address::from_str(env, text))
}

/// What a node signs to say it belongs to `provider`, on this contract only:
/// `skyjar:join:<contract>:<provider>`.
pub fn join_message(env: &Env, provider: &Address) -> Bytes {
    let mut message = Bytes::from_slice(env, b"skyjar:join:");
    message.append(&env.current_contract_address().to_string().into());
    message.push_back(b':');
    message.append(&provider.to_string().into());
    message
}
