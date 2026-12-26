import { STROOPS_PER_USDC } from "@skyjar/sdk";
import { Hono } from "hono";
import { z } from "zod";
import { conflict, notFound } from "../errors";
import type { Services } from "../services";
import { field, limit, readBody } from "./http";

const GIFT = 100n * STROOPS_PER_USDC;
/** Nobody needs more test money than this. */
const ENOUGH = 1_000n * STROOPS_PER_USDC;

/** Test networks only: free test USDC, and a Lightning wallet anyone can use. */
export function sandboxRoutes({ chain, wallets, testWallet }: Services) {
  const wallet = () => {
    if (!testWallet) throw notFound("There is no test wallet here.");
    return testWallet;
  };

  return new Hono()
    .post("/usdc", limit(60), async (c) => {
      const { address } = await readBody(c, z.object({ address: field.account }));
      if (!(await wallets.canHoldUsdc(address))) throw conflict("Open the wallet first.");
      if ((await chain.contract.balance(address)) >= ENOUGH) throw conflict("You have plenty of test USDC already.");
      return c.json({ hash: await wallets.mint(address, GIFT) });
    })
    .post("/invoices", limit(30), async (c) => {
      const { sats, note } = await readBody(c, z.object({ sats: field.sats.unwrap(), note: field.note }));
      return c.json({ invoice: await wallet().invoice(sats, note ?? "Test invoice") }, 201);
    })
    .post("/payments", limit(30), async (c) => {
      const { invoice } = await readBody(c, z.object({ invoice: z.string().max(4_000) }));
      return c.json(await wallet().pay(invoice));
    })
    .get("/payments/:hash", async (c) => c.json(await wallet().payment(c.req.param("hash"))));
}
