//! Persistent provider state: what was requested, what arrived, what succeeded.
//! Written to a JSON file after every change so a restart picks up where it
//! stopped.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct HeldPayment {
    pub payment_hash: String,
    pub msat: u64,
    pub description: String,
    /// "awaiting" -> "claimable" -> "claimed" | "failed"
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub claim_deadline: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preimage: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OutgoingPayment {
    pub payment_hash: String,
    pub invoice: String,
    pub msat: u64,
    /// "pending" | "succeeded" | "failed"
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preimage: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fee_paid_msat: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct InstantPayment {
    pub payment_hash: String,
    pub msat: u64,
    pub description_hash: String,
}

/// An append-only record the API service polls (or pushes to a webhook).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ProviderEvent {
    pub id: u64,
    pub kind: String,
    pub payment_hash: String,
    pub msat: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preimage: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub claim_deadline: Option<u32>,
    pub at: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct State {
    pub held: BTreeMap<String, HeldPayment>,
    pub outgoing: BTreeMap<String, OutgoingPayment>,
    pub instant: BTreeMap<String, InstantPayment>,
    pub events: Vec<ProviderEvent>,
    pub next_event_id: u64,
}

pub struct Store {
    path: PathBuf,
    inner: Mutex<State>,
}

impl Store {
    pub fn open(dir: &str) -> anyhow::Result<Self> {
        std::fs::create_dir_all(dir)?;
        let path = PathBuf::from(dir).join("skyjar-provider-state.json");
        let state = if path.exists() {
            serde_json::from_slice(&std::fs::read(&path)?).unwrap_or_default()
        } else {
            State::default()
        };
        Ok(Store { path, inner: Mutex::new(state) })
    }

    pub fn snapshot(&self) -> State {
        self.inner.lock().unwrap().clone()
    }

    pub fn with<R>(&self, f: impl FnOnce(&mut State) -> R) -> R {
        let mut guard = self.inner.lock().unwrap();
        let out = f(&mut guard);
        if let Ok(json) = serde_json::to_vec_pretty(&*guard) {
            let tmp = self.path.with_extension("json.tmp");
            if std::fs::write(&tmp, &json).is_ok() {
                let _ = std::fs::rename(&tmp, &self.path);
            }
        }
        out
    }
}

/// Append an event to the pollable log.
pub fn push_event(
    state: &mut State,
    kind: &str,
    payment_hash: &str,
    msat: u64,
    preimage: Option<String>,
    claim_deadline: Option<u32>,
) {
    state.next_event_id += 1;
    let id = state.next_event_id;
    state.events.push(ProviderEvent {
        id,
        kind: kind.to_string(),
        payment_hash: payment_hash.to_string(),
        msat,
        preimage,
        claim_deadline,
        at: now_secs(),
    });
    if state.events.len() > 2_000 {
        let drop = state.events.len() - 2_000;
        state.events.drain(0..drop);
    }
}

pub fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}
