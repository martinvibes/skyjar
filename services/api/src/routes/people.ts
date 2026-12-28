import type { Account, Activity } from "@skyjar/sdk";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { showPayment } from "../flows/payments";
import { readUsdc } from "../flows/recipients";
import type { Services } from "../services";
import { showDeposit } from "../stellar/deposits";
import { field, limit, once, readBody } from "./http";

const RECENT = "ORDER BY created_at DESC LIMIT 100";

/** Opening a wallet, signing in, and everything that belongs to one person. */
export function peopleRoutes({ chain, sessions, names, links, wallets, incomings, store }: Services) {
  const signedIn = (c: Context) => sessions.read(c.req.header("authorization")?.replace(/^Bearer /, ""));
  const account = (address: string): Account => ({
    address,
    name: names.ensure(address),
    lightningAddress: names.lightningAddress(address),
  });

  return new Hono()
    .post("/wallets", limit(60), async (c) => {
      const { address } = await readBody(c, z.object({ address: field.account }));
      return c.json({ transaction: await wallets.open(address) });
    })
    .post("/wallets/signed", limit(60), async (c) => {
      const { transaction } = await readBody(c, z.object({ transaction: z.string().max(10_000) }));
      await wallets.finish(transaction);
      return c.json({ ok: true });
    })

    .post("/session/challenge", limit(60), async (c) => {
      const { address } = await readBody(c, z.object({ address: field.account }));
      return c.json({ message: sessions.challenge(address) });
    })
    .post("/session", limit(60), async (c) => {
      const { message, signature } = await readBody(c, z.object({ message: z.string(), signature: z.string() }));
      const { address, token, expiresAt } = sessions.open(message, signature);
      return c.json({ token, expiresAt, account: account(address) });
    })

    .get("/me", (c) => c.json(account(signedIn(c))))
    .put("/me/name", limit(60), async (c) => {
      const me = signedIn(c);
      const { name } = await readBody(c, z.object({ name: z.string() }));
      names.choose(me, name);
      return c.json(account(me));
    })
    .get("/me/activity", (c) => {
      const me = signedIn(c);
      // A payment that answers someone's invoice is in their list already, as that invoice.
      const mine = "(payer = ? AND state != 'signing') OR (receiver = ? AND state = 'settled' AND hash IS NULL)";
      const activity: Activity[] = [
        ...store.payments
          .find(`${mine} ${RECENT}`, me, me)
          .map((row) => showPayment(row, chain.address)),
        ...store.incoming
          .find(`receiver = ? AND state NOT IN ('waiting', 'expired') ${RECENT}`, me)
          .map((row) => incomings.show(row)),
        ...store.deposits.find(`receiver = ? ${RECENT}`, me).map((row) => showDeposit(row, chain.address)),
      ];
      return c.json(activity.sort((a, b) => b.createdAt - a.createdAt));
    })

    .get("/me/links", (c) => c.json(links.of(signedIn(c))))
    .post("/me/links", limit(60), once(), async (c) => {
      const me = signedIn(c);
      const wanted = await readBody(c, z.object({ title: z.string(), usdc: field.usdc, once: z.boolean().default(false) }));
      return c.json(links.create(me, { ...wanted, usdc: wanted.usdc ? readUsdc(wanted.usdc) : null }), 201);
    })
    .delete("/me/links/:id", (c) => c.json(links.close(signedIn(c), c.req.param("id"))));
}
