/**
 * Watcher: turns Lightning node events into contract state changes.
 *
 *   outgoing "succeeded"  -> claim(preimage): provider gets USDC + bond, payer's invoice is paid
 *   outgoing "failed"     -> cancel_payment: payer's USDC is unlocked at once
 *   hold invoice "claimable" -> lock(receiver, amount, hash): receiver's USDC is now reserved
 *   instant invoice "received" -> deliver(hash, receiver, amount): from the provider's deposit
 *
 * Every handler is idempotent: a duplicate or already-settled event is logged
 * and skipped, never retried into a second payout.
 */
import { providerClient, type ProviderEvent } from "./provider";
import { contractWrites } from "./stellar";
import { addEvent, db } from "./store";

const POLL_MS = 1500;

export async function handleProviderEvent(ev: ProviderEvent): Promise<void> {
  const hash = ev.payment_hash;
  switch (ev.kind) {
    case "succeeded": {
      const payment = db.payments.byHash(hash);
      if (!payment || payment.state === "paid") return;
      if (!ev.preimage) {
        console.error(`watcher: succeeded ${hash} has no preimage`);
        return;
      }
      const res = await contractWrites.claim(ev.preimage);
      payment.state = "paid";
      payment.preimage = ev.preimage;
      payment.claimTxHash = res.txHash;
      db.payments.put(payment);
      addEvent("payment.paid", payment.id, res.txHash);
      return;
    }
    case "failed": {
      const payment = db.payments.byHash(hash);
      if (!payment || payment.state !== "paying") return;
      try {
        const res = await contractWrites.cancelPayment(hash);
        payment.refundTxHash = res.txHash;
      } catch (err) {
        // Already settled or never locked: record why and move on.
        payment.error = `cancel_payment: ${(err as Error).message}`;
      }
      payment.state = "refunded";
      db.payments.put(payment);
      addEvent("payment.refunded", payment.id, ev.reason);
      return;
    }
    case "claimable": {
      const req = db.requests.byHash(hash);
      if (!req || req.state !== "awaiting_payment") return;
      const deadline = Math.floor(Date.now() / 1000) + 3600;
      try {
        const res = await contractWrites.lock(req.receiver, BigInt(req.amount), hash, deadline);
        req.state = "locked";
        req.lockDeadline = deadline;
        req.lockTxHash = res.txHash;
        req.claimableAmountMsat = ev.msat;
        req.paidVia = "lightning";
        db.requests.put(req);
        addEvent("request.locked", req.id, res.txHash);
      } catch (err) {
        req.state = "expired";
        db.requests.put(req);
        addEvent("request.lock_failed", req.id, (err as Error).message);
        await providerClient.failHeld(hash).catch(() => undefined);
      }
      return;
    }
    case "received": {
      const inst = db.instants.get(hash);
      if (!inst || inst.state === "delivered") return;
      try {
        const res = await contractWrites.deliver(hash, inst.receiver, BigInt(inst.amount));
        inst.deliverTxHash = res.txHash;
        addEvent("instant.delivered", hash, res.txHash);
      } catch (err) {
        // AlreadyDelivered: someone called claim_unpaid first and the
        // receiver was already paid from the deposit. Nothing left to do.
        if (!/AlreadyDelivered|Error\(Contract, #33\)/.test((err as Error).message)) throw err;
        addEvent("instant.already_delivered", hash, "claim_unpaid");
      }
      inst.state = "delivered";
      db.instants.put(inst);
      return;
    }
    default:
      return;
  }
}

async function pollOnce(): Promise<void> {
  const cursor = db.providerEventCursor.get();
  const { events } = await providerClient.events(cursor);
  for (const ev of events) {
    try {
      await handleProviderEvent(ev);
    } catch (err) {
      // Contract or network hiccup: leave the cursor before this event so it
      // is retried on the next poll.
      console.error(`watcher: event ${ev.id} (${ev.kind}) failed:`, (err as Error).message);
      return;
    }
    db.providerEventCursor.set(ev.id);
  }
}

export function startWatcher(): () => void {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const loop = async () => {
    if (stopped) return;
    try {
      await pollOnce();
    } catch (err) {
      // Provider not reachable yet: keep polling quietly.
      if (!/fetch failed|ECONNREFUSED/.test((err as Error).message)) {
        console.error("watcher:", (err as Error).message);
      }
    }
    if (!stopped) timer = setTimeout(loop, POLL_MS);
  };
  void loop();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
