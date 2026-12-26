//! Event loop: turns LDK events into provider state and a pollable event log.

use std::sync::Arc;

use ldk_node::{Event, Node};

use crate::state::Store;

pub async fn run(node: Arc<Node>, store: Arc<Store>) {
    loop {
        let event = node.next_event_async().await;
        let res: Result<(), ()> = match &event {
            Event::PaymentClaimable { payment_hash, claimable_amount_msat, claim_deadline, .. } => {
                let hash = hex::encode(payment_hash.0);
                store.with(|s| {
                    let msat = s
                        .held
                        .get(&hash)
                        .map(|h| h.msat)
                        .unwrap_or(*claimable_amount_msat);
                    if let Some(held) = s.held.get_mut(&hash) {
                        held.status = "claimable".to_string();
                        held.claim_deadline = *claim_deadline;
                    }
                    crate::state::push_event(s, "claimable", &hash, msat, None, *claim_deadline);
                });
                Ok(())
            }
            Event::PaymentSuccessful { payment_hash, payment_preimage, fee_paid_msat, .. } => {
                let hash = hex::encode(payment_hash.0);
                let preimage = payment_preimage.map(|p| hex::encode(p.0));
                store.with(|s| {
                    let msat = s.outgoing.get(&hash).map(|o| o.msat).unwrap_or(0);
                    if let Some(out) = s.outgoing.get_mut(&hash) {
                        out.status = "succeeded".to_string();
                        out.preimage = preimage.clone();
                        out.fee_paid_msat = *fee_paid_msat;
                    }
                    crate::state::push_event(s, "succeeded", &hash, msat, preimage.clone(), None);
                });
                Ok(())
            }
            Event::PaymentFailed { payment_hash, reason, .. } => {
                if let Some(ph) = payment_hash {
                    let hash = hex::encode(ph.0);
                    let reason_text = reason.as_ref().map(|r| format!("{:?}", r));
                    store.with(|s| {
                        if let Some(out) = s.outgoing.get_mut(&hash) {
                            out.status = "failed".to_string();
                            out.reason = reason_text.clone();
                        }
                        crate::state::push_event(s, "failed", &hash, 0, None, None);
                    });
                }
                Ok(())
            }
            Event::PaymentReceived { payment_hash, amount_msat, .. } => {
                let hash = hex::encode(payment_hash.0);
                store.with(|s| {
                    crate::state::push_event(s, "received", &hash, *amount_msat, None, None);
                });
                Ok(())
            }
            _ => Ok(()),
        };
        if let Err(e) = res {
            eprintln!("event handling error");
        }
        if let Err(e) = node.event_handled() {
            eprintln!("event_handled error: {e}");
        }
    }
}
