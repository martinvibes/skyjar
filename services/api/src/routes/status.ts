import { fromStroops, type CashOut, type Status } from "@skyjar/sdk";
import { Hono } from "hono";
import type { Services } from "../services";

/** Where Paycrest pays out, checked against its live API in December 2026. Nothing is connected yet, and the app says so. */
const CASH_OUT: CashOut = {
  status: "in the works",
  partner: "Paycrest",
  corridors: [
    {
      currency: "NGN",
      country: "Nigeria",
      methods: ["Bank transfer"],
      places: ["GTBank", "Access Bank", "UBA", "Zenith Bank", "First Bank", "OPay", "Kuda", "Moniepoint", "PalmPay"],
      reach: 448,
    },
    { currency: "KES", country: "Kenya", methods: ["Bank transfer", "Mobile money"], places: ["M-PESA", "Airtel Money", "Equity Bank"], reach: 42 },
    {
      currency: "GHS",
      country: "Ghana",
      methods: ["Bank transfer", "Mobile money"],
      places: ["MTN Mobile Money", "Telecel Cash", "GCB Bank", "Zenith Bank", "UBA"],
      reach: 32,
    },
    {
      currency: "TZS",
      country: "Tanzania",
      methods: ["Bank transfer", "Mobile money"],
      places: ["Airtel Money", "Mixx by Yas", "CRDB Bank", "NMB Bank"],
      reach: 54,
    },
    { currency: "UGX", country: "Uganda", methods: ["Mobile money"], places: ["MTN Mobile Money", "Airtel Money"], reach: 2 },
    { currency: "RWF", country: "Rwanda", methods: ["Mobile money"], places: ["MTN Mobile Money", "Airtel Money"], reach: 2 },
    { currency: "ZMW", country: "Zambia", methods: ["Mobile money"], places: ["MTN Mobile Money", "Airtel Money", "Zamtel Money"], reach: 3 },
  ],
};

export function statusRoutes({ config, chain, provider, rates, dollars, testWallet }: Services) {
  return new Hono()
    .get("/status", async (c) => {
      const { state } = provider;
      const status: Status = {
        network: chain.deployment.network,
        contract: chain.deployment.contract,
        token: chain.deployment.token,
        provider: state && {
          address: chain.address,
          nodeId: state.record.nodeId,
          deposit: fromStroops(state.record.deposit),
          balance: fromStroops(state.balance),
          leaveAfter: state.record.leaveAfter,
          canPaySats: Math.floor(state.canPayMsat / 1_000),
          canTakeSats: Math.floor(state.canTakeMsat / 1_000),
        },
        lightningNetwork: state?.node.network ?? null,
        msatPerUsdc: await rates.msatPerUsdc().then(Number, () => null),
        feeBps: config.feeBps,
        bond: fromStroops(config.bond),
        maxPayment: fromStroops(config.maxPayment),
        deadlineSeconds: config.deadlineSeconds,
        sandbox: { usdc: dollars !== null, wallet: testWallet !== null },
      };
      return c.json(status);
    })
    .get("/cash-out", (c) => c.json(CASH_OUT));
}
