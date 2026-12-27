import { Keypair } from "@stellar/stellar-sdk";
import type { IncomingRow, LockRow, PaymentRow } from "../src/store";

export const ADA = Keypair.random().publicKey();
export const BEN = Keypair.random().publicKey();

export function payment(changes: Partial<PaymentRow> = {}): PaymentRow {
  return {
    id: "p1",
    kind: "lightning",
    state: "signing",
    payer: ADA,
    recipient: "a Lightning invoice",
    receiver: null,
    link_id: null,
    amount: "100500000",
    fee: "500000",
    bond: "5000000",
    deadline: Math.floor(Date.now() / 1_000) + 3_600,
    invoice: "lnbcrt1example",
    msat: 20_000_000,
    hash: "ab".repeat(32),
    order_id: null,
    phone: null,
    operator: null,
    ngn: null,
    entry: null,
    preimage: null,
    lock_tx: null,
    end_tx: null,
    problem: null,
    drill: 0,
    tries: 0,
    check_at: 0,
    created_at: Date.now(),
    updated_at: Date.now(),
    ...changes,
  };
}

export function incoming(changes: Partial<IncomingRow> = {}): IncomingRow {
  return {
    hash: "cd".repeat(32),
    state: "waiting",
    receiver: BEN,
    link_id: null,
    note: "",
    amount: "50000000",
    msat: 10_000_000,
    invoice: "lnbcrt1incoming",
    invoice_id: "12".repeat(32),
    terms: "[]",
    preimage: "ef".repeat(32),
    expires_at: Math.floor(Date.now() / 1_000) + 900,
    phone: null,
    ngn: null,
    end_tx: null,
    problem: null,
    drill: 0,
    tries: 0,
    check_at: 0,
    created_at: Date.now(),
    updated_at: Date.now(),
    ...changes,
  };
}

/** A lock for `incoming()`. */
export function lock(changes: Partial<LockRow> = {}): LockRow {
  return {
    hash: "cd".repeat(32),
    state: "open",
    receiver: BEN,
    amount: "50000000",
    deadline: Math.floor(Date.now() / 1_000) + 7_200,
    lock_tx: "tx-lock",
    end_tx: null,
    problem: null,
    tries: 0,
    check_at: 0,
    created_at: Date.now(),
    updated_at: Date.now(),
    ...changes,
  };
}
