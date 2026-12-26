import { fromStroops, type CashOut, type Status } from "@skyjar/sdk";
import { Hono } from "hono";
import type { Services } from "../services";

/** Where Paycrest pays out. Nothing is connected yet, and the app says so. */
const CASH_OUT: CashOut = {
  status: "in the works",
  partner: "Paycrest",
  corridors: [
    { currency: "NGN", country: "Nigeria", methods: ["Bank transfer"] },
    { currency: "KES", country: "Kenya", methods: ["Bank transfer", "Mobile money"] },
    { currency: "GHS", country: "Ghana", methods: ["Bank transfer", "Mobile money"] },
    { currency: "UGX", country: "Uganda", methods: ["Mobile money"] },
    { currency: "TZS", country: "Tanzania", methods: ["Mobile money"] },
    { currency: "XOF", country: "Benin, Côte d'Ivoire, Senegal, Togo", methods: ["Mobile money"] },
    { currency: "INR", country: "India", methods: ["Bank transfer"] },
  ],
};

export function statusRoutes({ config, chain, provider, rates, wallets, testWallet }: Services) {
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
        sandbox: { usdc: wallets.canMint, wallet: testWallet !== null },
      };
      return c.json(status);
    })
    .get("/cash-out", (c) => c.json(CASH_OUT));
}
