/**
 * In-memory records for quotes, payments, payment-link requests, instant
 * invoices and top-ups. Persisted to a JSON file when SKYJAR_STATE_FILE is
 * set, so a restart keeps in-flight records.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { config } from "./config";

export type PaymentState =
  | "awaiting_signature"
  | "locked"
  | "paying"
  | "paid"
  | "refunded"
  | "failed";

export interface Quote {
  id: string;
  kind: "invoice";
  invoice: string;
  paymentHash: string;
  msat: number;
  usdcBase: string; // stroops as string
  fee: string;
  total: string;
  bond: string;
  rate: number; // msat per USDC
  rateSource: string;
  provider: string;
  createdAt: number;
  expiresAt: number;
}

export interface PaymentRecord {
  id: string;
  quoteId: string;
  payer: string;
  provider: string;
  paymentHash: string;
  invoice: string;
  amount: string;
  bond: string;
  deadline: number;
  state: PaymentState;
  txXdr?: string;
  txHash?: string;
  claimTxHash?: string;
  refundTxHash?: string;
  preimage?: string;
  error?: string;
}

export type RequestState = "awaiting_invoice" | "awaiting_payment" | "locked" | "claimed" | "expired";

export interface RequestRecord {
  id: string;
  receiver: string;
  amount: string; // stroops
  memo: string;
  state: RequestState;
  paymentHash?: string;
  invoice?: string;
  claimableAmountMsat?: number;
  lockDeadline?: number;
  lockTxHash?: string;
  claimTxHash?: string;
  /** How the USDC got locked: a Lightning payer (provider lock) or a Stellar payer (escrow). */
  paidVia?: "lightning" | "escrow";
  /** Deadline proposed to a Stellar payer for the escrow. */
  escrowDeadline?: number;
  createdAt: number;
}

export interface InstantRecord {
  paymentHash: string;
  receiver: string;
  msat: number;
  amount: string; // stroops owed to receiver
  terms: string;
  state: "awaiting_payment" | "delivered";
  deliverTxHash?: string;
  createdAt: number;
}

export interface TopupRecord {
  id: string;
  phone: string;
  network: string;
  ngn: number;
  simulated: boolean;
  status: "SUCCESSFUL" | "FAILED";
  reference: string;
  createdAt: number;
}

export interface ApiEvent {
  id: number;
  kind: string;
  ref: string;
  detail?: string;
  at: number;
}

interface Persisted {
  quotes: Record<string, Quote>;
  payments: Record<string, PaymentRecord>;
  requests: Record<string, RequestRecord>;
  instants: Record<string, InstantRecord>;
  topups: Record<string, TopupRecord>;
  events: ApiEvent[];
  nextEventId: number;
  providerEventCursor: number;
}

function emptyState(): Persisted {
  return { quotes: {}, payments: {}, requests: {}, instants: {}, topups: {}, events: [], nextEventId: 0, providerEventCursor: 0 };
}

const state: Persisted = (() => {
  if (config.stateFile && existsSync(config.stateFile)) {
    try {
      return { ...emptyState(), ...JSON.parse(readFileSync(config.stateFile, "utf8")) };
    } catch {
      /* fall through to empty state */
    }
  }
  return emptyState();
})();

export function persist(): void {
  if (!config.stateFile) return;
  try {
    writeFileSync(config.stateFile, JSON.stringify(state, null, 2));
  } catch (err) {
    console.error("persist failed", err);
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

export function addEvent(kind: string, ref: string, detail?: string): ApiEvent {
  state.nextEventId += 1;
  const ev: ApiEvent = { id: state.nextEventId, kind, ref, detail, at: Math.floor(Date.now() / 1000) };
  state.events.push(ev);
  if (state.events.length > 1000) state.events.splice(0, state.events.length - 1000);
  persist();
  return ev;
}

export const db = {
  state,
  quotes: {
    put: (q: Quote) => {
      state.quotes[q.id] = q;
      persist();
      return q;
    },
    get: (id: string) => state.quotes[id],
  },
  payments: {
    put: (p: PaymentRecord) => {
      state.payments[p.id] = p;
      persist();
      return p;
    },
    get: (id: string) => state.payments[id],
    byHash: (hash: string) => Object.values(state.payments).find((p) => p.paymentHash === hash),
    list: () => Object.values(state.payments),
  },
  requests: {
    put: (r: RequestRecord) => {
      state.requests[r.id] = r;
      persist();
      return r;
    },
    get: (id: string) => state.requests[id],
    byHash: (hash: string) => Object.values(state.requests).find((r) => r.paymentHash === hash),
  },
  instants: {
    put: (i: InstantRecord) => {
      state.instants[i.paymentHash] = i;
      persist();
      return i;
    },
    get: (hash: string) => state.instants[hash],
  },
  topups: {
    put: (t: TopupRecord) => {
      state.topups[t.id] = t;
      persist();
      return t;
    },
  },
  events: {
    after: (after: number) => state.events.filter((e) => e.id > after),
  },
  providerEventCursor: {
    get: () => state.providerEventCursor,
    set: (v: number) => {
      state.providerEventCursor = v;
      persist();
    },
  },
};
