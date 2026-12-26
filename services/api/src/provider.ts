/**
 * Client for the provider service's local control API (services/provider).
 * The provider holds the Lightning node; this process holds the provider's
 * Stellar key. Together they are one operator.
 */
import { config } from "./config";

export interface ProviderEvent {
  id: number;
  kind: string;
  payment_hash: string;
  msat: number;
  preimage?: string;
  claim_deadline?: number;
  reason?: string;
  at: number;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${config.provider.controlUrl}${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`provider ${path} failed (${res.status}): ${(body as { error?: string }).error ?? "unknown"}`);
  }
  return body as T;
}

export const providerClient = {
  health: () => call<{ ok: boolean; node_id: string }>("/health"),
  node: () => call<{ node_id: string; pubkey_hex: string; balances: string }>("/node"),

  holdInvoice: (paymentHash: string, msat: number, description: string, expirySecs = 3600) =>
    call<{ invoice: string; payment_hash: string }>("/hold-invoice", {
      method: "POST",
      body: JSON.stringify({ payment_hash: paymentHash, msat, description, expiry_secs: expirySecs }),
    }),

  instantInvoice: (msat: number, descriptionHash: string, expirySecs = 3600) =>
    call<{ invoice: string; payment_hash: string }>("/instant-invoice", {
      method: "POST",
      body: JSON.stringify({ msat, description_hash: descriptionHash, expiry_secs: expirySecs }),
    }),

  pay: (invoice: string, maxTotalCltvExpiryDelta = 288) =>
    call<{ payment_hash: string; msat: number }>("/pay", {
      method: "POST",
      body: JSON.stringify({ invoice, max_total_cltv_expiry_delta: maxTotalCltvExpiryDelta }),
    }),

  claimHeld: (paymentHash: string, claimableAmountMsat: number, preimage: string) =>
    call<{ ok: boolean }>("/claim", {
      method: "POST",
      body: JSON.stringify({
        payment_hash: paymentHash,
        claimable_amount_msat: claimableAmountMsat,
        preimage,
      }),
    }),

  failHeld: (paymentHash: string) =>
    call<{ ok: boolean }>("/fail", { method: "POST", body: JSON.stringify({ payment_hash: paymentHash }) }),

  events: (after = 0) => call<{ events: ProviderEvent[]; now: number }>(`/events?after=${after}`),
};
