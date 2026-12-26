//! The two things LDK tells us once and does not keep: which payments it is
//! holding for us, and why a payment failed. Saved to disk after every change.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use anyhow::Context;
use serde::{Deserialize, Serialize};

const MAX_FAILURES: usize = 1_000;

/// A payment that has arrived but is not claimed. The sender's money is locked
/// until we claim it or give it back.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Held {
    pub payment_hash: String,
    pub msat: u64,
    /// Block height at which it goes back to the sender by itself.
    pub claim_deadline: Option<u32>,
}

#[derive(Default, Deserialize, Serialize)]
struct Data {
    held: BTreeMap<String, Held>,
    /// Oldest first.
    failures: Vec<(String, String)>,
}

pub struct Records {
    path: PathBuf,
    data: Mutex<Data>,
}

impl Records {
    pub fn open(dir: &str) -> anyhow::Result<Self> {
        std::fs::create_dir_all(dir).with_context(|| format!("cannot create {dir}"))?;
        let path = Path::new(dir).join("records.json");
        let data = match std::fs::read(&path) {
            Ok(bytes) => serde_json::from_slice(&bytes).with_context(|| format!("{} is damaged", path.display()))?,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Data::default(),
            Err(error) => return Err(error).with_context(|| format!("cannot read {}", path.display())),
        };
        Ok(Self { path, data: Mutex::new(data) })
    }

    pub fn hold(&self, held: Held) -> anyhow::Result<()> {
        self.change(|data| {
            data.held.insert(held.payment_hash.clone(), held);
        })
    }

    pub fn release(&self, payment_hash: &str) -> anyhow::Result<()> {
        self.change(|data| {
            data.held.remove(payment_hash);
        })
    }

    pub fn held(&self, payment_hash: &str) -> Option<Held> {
        self.data.lock().unwrap().held.get(payment_hash).cloned()
    }

    /// Everything still held at `height`.
    pub fn all_held(&self, height: u32) -> Vec<Held> {
        let data = self.data.lock().unwrap();
        data.held
            .values()
            .filter(|held| held.claim_deadline.is_none_or(|deadline| height < deadline))
            .cloned()
            .collect()
    }

    pub fn fail(&self, payment_hash: String, reason: String) -> anyhow::Result<()> {
        self.change(|data| {
            data.failures.retain(|(hash, _)| *hash != payment_hash);
            data.failures.push((payment_hash, reason));
            let extra = data.failures.len().saturating_sub(MAX_FAILURES);
            data.failures.drain(..extra);
        })
    }

    pub fn failure(&self, payment_hash: &str) -> Option<String> {
        let data = self.data.lock().unwrap();
        data.failures.iter().rev().find(|(hash, _)| hash == payment_hash).map(|(_, reason)| reason.clone())
    }

    /// Write to a new file and swap it in, so a crash cannot leave half a file.
    fn change(&self, edit: impl FnOnce(&mut Data)) -> anyhow::Result<()> {
        let mut data = self.data.lock().unwrap();
        edit(&mut data);
        let next = self.path.with_extension("json.new");
        std::fs::write(&next, serde_json::to_vec(&*data)?)?;
        std::fs::rename(&next, &self.path)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> String {
        let dir = std::env::temp_dir().join(format!("skyjar-records-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir.to_str().unwrap().to_string()
    }

    fn held(payment_hash: &str, claim_deadline: Option<u32>) -> Held {
        Held { payment_hash: payment_hash.into(), msat: 1_000, claim_deadline }
    }

    #[test]
    fn held_payments_survive_a_restart() {
        let dir = temp_dir("restart");
        let records = Records::open(&dir).unwrap();
        records.hold(held("aa", Some(100))).unwrap();
        records.hold(held("bb", Some(100))).unwrap();
        records.release("bb").unwrap();
        drop(records);

        let records = Records::open(&dir).unwrap();
        assert_eq!(records.held("aa").unwrap().msat, 1_000);
        assert!(records.held("bb").is_none());
    }

    #[test]
    fn a_payment_past_its_block_is_no_longer_ours_to_claim() {
        let records = Records::open(&temp_dir("deadline")).unwrap();
        records.hold(held("aa", Some(100))).unwrap();
        records.hold(held("bb", None)).unwrap();
        assert_eq!(records.all_held(99).len(), 2);
        assert_eq!(records.all_held(100).len(), 1);
    }

    #[test]
    fn the_latest_reason_for_a_failure_wins() {
        let records = Records::open(&temp_dir("failures")).unwrap();
        records.fail("aa".into(), "no route".into()).unwrap();
        records.fail("aa".into(), "timed out".into()).unwrap();
        assert_eq!(records.failure("aa").as_deref(), Some("timed out"));
        assert_eq!(records.failure("bb"), None);
    }
}
