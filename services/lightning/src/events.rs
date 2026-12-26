//! Follows what happens on the node and saves what LDK will not repeat.

use std::sync::Arc;

use ldk_node::lightning::events::PaymentFailureReason;
use ldk_node::{Event, Node};

use crate::records::{Held, Records};

pub async fn follow(node: Arc<Node>, records: Arc<Records>) {
    loop {
        let event = node.next_event_async().await;
        // An event is only marked as handled once it is saved. Until then LDK
        // gives it to us again, including after a restart.
        if let Err(error) = record(&event, &records) {
            log::error!("could not save {event:?}: {error:#}");
            tokio::time::sleep(std::time::Duration::from_secs(1)).await;
            continue;
        }
        if let Err(error) = node.event_handled() {
            log::error!("could not mark an event as handled: {error}");
        }
    }
}

fn record(event: &Event, records: &Records) -> anyhow::Result<()> {
    match event {
        Event::PaymentClaimable { payment_hash, claimable_amount_msat, claim_deadline, .. } => {
            let payment_hash = hex::encode(payment_hash.0);
            log::info!("holding {claimable_amount_msat} msat for {payment_hash}");
            records.hold(Held { payment_hash, msat: *claimable_amount_msat, claim_deadline: *claim_deadline })
        }
        Event::PaymentReceived { payment_hash, amount_msat, .. } => {
            let payment_hash = hex::encode(payment_hash.0);
            log::info!("received {amount_msat} msat for {payment_hash}");
            records.release(&payment_hash)
        }
        Event::PaymentFailed { payment_hash: Some(payment_hash), reason, .. } => {
            let payment_hash = hex::encode(payment_hash.0);
            let reason = explain(*reason);
            log::info!("could not pay {payment_hash}: {reason}");
            records.fail(payment_hash, reason.to_string())
        }
        _ => Ok(()),
    }
}

fn explain(reason: Option<PaymentFailureReason>) -> &'static str {
    match reason {
        Some(PaymentFailureReason::RecipientRejected) => "The receiving wallet turned it down.",
        Some(PaymentFailureReason::RouteNotFound) => "No Lightning route reaches this wallet right now.",
        Some(PaymentFailureReason::RetriesExhausted) => "Every Lightning route to this wallet failed.",
        Some(PaymentFailureReason::PaymentExpired) => "The invoice expired before it could be paid.",
        _ => "The Lightning payment failed.",
    }
}
