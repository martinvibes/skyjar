/**
 * Cash out: USDC -> local currency bank transfer through Paycrest.
 *
 * STATUS: PLANNED. This module exposes the corridor list and the request
 * shape the app uses, and refuses to move money until the Paycrest
 * integration in docs/CASHOUT.md is wired up. Nothing here pretends to have
 * sent a naira.
 */
import { config } from "./config";

export interface Corridor {
  currency: string;
  country: string;
  methods: string[];
}

/** Paycrest's published payout corridors (subset). */
export const CORRIDORS: Corridor[] = [
  { currency: "NGN", country: "Nigeria", methods: ["bank_transfer"] },
  { currency: "KES", country: "Kenya", methods: ["bank_transfer", "mobile_money"] },
  { currency: "GHS", country: "Ghana", methods: ["bank_transfer", "mobile_money"] },
  { currency: "UGX", country: "Uganda", methods: ["mobile_money"] },
  { currency: "TZS", country: "Tanzania", methods: ["mobile_money"] },
  { currency: "XOF", country: "West Africa (Benin, Côte d'Ivoire, Senegal, Togo)", methods: ["mobile_money"] },
  { currency: "XAF", country: "Central Africa (Cameroon)", methods: ["mobile_money"] },
  { currency: "INR", country: "India", methods: ["bank_transfer"] },
  { currency: "CNY", country: "China", methods: ["bank_transfer"] },
  { currency: "AED", country: "United Arab Emirates", methods: ["bank_transfer"] },
];

export function isPlanned(): boolean {
  return config.cashout.mode !== "live";
}

export function cashoutOptions() {
  return {
    status: isPlanned() ? ("planned" as const) : ("live" as const),
    partner: "Paycrest",
    partnerUrl: "https://www.paycrest.io/",
    docs: "docs/CASHOUT.md",
    corridors: CORRIDORS,
    note: isPlanned()
      ? "Cash out to local currency is being built with Paycrest. This endpoint lists the corridors it will support; it does not move money yet."
      : "Live.",
  };
}

export interface CashoutRequest {
  amountUsdc: string;
  currency: string;
  beneficiary: { name: string; account: string; institution: string };
}

export function cashoutResult(req: CashoutRequest) {
  if (isPlanned()) {
    return {
      httpStatus: 501,
      body: {
        status: "planned" as const,
        partner: "Paycrest",
        message: "Cash out to local currency is in the works (Paycrest). No funds were moved.",
        requested: { amountUsdc: req.amountUsdc, currency: req.currency },
      },
    };
  }
  throw new Error("live Paycrest integration is not enabled in this build");
}
