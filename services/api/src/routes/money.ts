import { fromStroops, type NewPayment, type Recipient } from "@skyjar/sdk";
import { Hono } from "hono";
import { z } from "zod";
import { badRequest } from "../errors";
import { showPayment } from "../flows/payments";
import type { Services } from "../services";
import { field, limit, once, readBody } from "./http";

/** Sending and receiving. None of it needs a sign-in: a payment is its payer's signature. */
export function moneyRoutes({ chain, recipients, payments, incomings, links, testWallet }: Services) {
  const drillsOnlyInTests = (drill?: boolean) => {
    if (drill && !testWallet) throw badRequest("Drills only run on test networks.");
  };

  return new Hono()
    .get("/recipient", limit(120), async (c) => {
      const found = await recipients.find(c.req.query("to") ?? "");
      const recipient: Recipient = {
        kind: found.kind,
        label: found.label,
        usdc: found.kind === "usdc" && found.usdc !== null ? fromStroops(found.usdc) : null,
        msat: found.kind === "lightning" ? found.msat : null,
        operator: found.kind === "airtime" ? found.phone.operator : null,
      };
      return c.json(recipient);
    })

    .post("/payments", limit(60), once(), async (c) => {
      const request = await readBody(
        c,
        z.object({
          // Not a contract: a smart wallet checks signatures with code of its own, and we pay for what it runs.
          payer: field.account,
          to: z.string().min(1).max(4_000),
          usdc: field.usdc,
          sats: field.sats,
          ngn: z.int().optional(),
          note: field.note,
          drill: field.drill,
        }),
      );
      drillsOnlyInTests(request.drill);
      const { row, sign } = await payments.create(request);
      const created: NewPayment = { payment: showPayment(row, chain.address), sign };
      return c.json(created, 201);
    })
    .get("/payments/:id", (c) => c.json(showPayment(payments.get(c.req.param("id")), chain.address)))
    .post("/payments/:id/signature", limit(60), async (c) => {
      const { entry } = await readBody(c, z.object({ entry: z.string().max(20_000) }));
      return c.json(showPayment(payments.submit(c.req.param("id"), entry), chain.address));
    })

    .post("/invoices", limit(60), once(), async (c) => {
      const request = await readBody(
        c,
        z.object({
          receiver: field.address,
          usdc: field.usdc,
          sats: field.sats,
          note: field.note,
          locked: z.boolean().optional(),
          drill: field.drill,
        }),
      );
      drillsOnlyInTests(request.drill);
      return c.json(incomings.show(await incomings.create(request)), 201);
    })
    .get("/invoices/:hash", (c) => c.json(incomings.show(incomings.get(c.req.param("hash")))))

    .get("/links/:id", (c) => c.json(links.view(c.req.param("id"))))
    .post("/links/:id/invoices", limit(60), once(), async (c) => {
      const { usdc } = await readBody(c, z.object({ usdc: field.usdc }));
      const link = links.open(c.req.param("id"));
      const row = await incomings.create({
        receiver: link.owner,
        usdc: link.usdc ? fromStroops(link.usdc) : usdc,
        note: link.title,
        linkId: link.id,
      });
      return c.json(incomings.show(row), 201);
    });
}
