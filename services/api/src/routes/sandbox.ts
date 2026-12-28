import { SkyjarError, STROOPS_PER_USDC } from "@skyjar/sdk";
import { Hono } from "hono";
import { z } from "zod";
import { conflict, notFound } from "../errors";
import type { Services } from "../services";
import { field, limit, once, readBody } from "./http";

const GIFT = 100n * STROOPS_PER_USDC;
/** Nobody needs more test money than this. */
const ENOUGH = 1_000n * STROOPS_PER_USDC;

/** Test networks only: free test USDC, a Lightning wallet anyone can use, and something to buy. */
export function sandboxRoutes({ chain, wallets, dollars, rates, testWallet, paidPrice }: Services) {
  const here = <T>(part: T | null, name = "test wallet"): T => {
    if (!part) throw notFound(`There is no ${name} here.`);
    return part;
  };

  return new Hono()
    .post("/usdc", limit(60), once(), async (c) => {
      const { address } = await readBody(c, z.object({ address: field.account }));
      if (!(await wallets.canHoldUsdc(address))) throw conflict("Open the wallet first.");
      if ((await chain.contract.balance(address)) >= ENOUGH) throw conflict("You have plenty of test USDC already.");
      return c.json({ hash: await here(dollars, "test USDC").buy(address, GIFT) });
    })
    .post("/invoices", limit(30), async (c) => {
      const { sats, note } = await readBody(c, z.object({ sats: field.sats.unwrap(), note: field.note }));
      const { invoice } = await here(testWallet).bill(sats, note ?? "Test invoice");
      return c.json({ invoice }, 201);
    })
    .post("/payments", limit(30), async (c) => {
      const { invoice } = await readBody(c, z.object({ invoice: z.string().max(4_000) }));
      return c.json(await here(testWallet).pay(invoice));
    })
    .get("/payments/:hash", async (c) => c.json(await here(testWallet).payment(c.req.param("hash"))))

    .get("/price", limit(30), async (c) => {
      const till = here(paidPrice);
      const credential = c.req.header("authorization");
      if (!credential) {
        c.header("www-authenticate", await till.bill());
        const message = "This costs 21 sats. Pay the invoice in the WWW-Authenticate header, then ask again with its receipt.";
        return c.json({ error: { code: "payment_required", message } }, 402);
      }
      if (!till.accepts(credential)) {
        throw new SkyjarError(401, "not_paid", "This pass has run out, or the receipt is not for it.");
      }
      const [msatPerUsdc, ngnPerUsdc] = await Promise.all([rates.msatPerUsdc(), rates.ngnPerUsdc()]);
      return c.json({ msatPerUsdc: Number(msatPerUsdc), ngnPerUsdc: Number(ngnPerUsdc), at: Date.now() });
    });
}
