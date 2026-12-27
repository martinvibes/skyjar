import { StrKey } from "@stellar/stellar-sdk";
import { fromStroops, msatFor, plainTerms, promiseTerms, SkyjarError, STROOPS_PER_USDC, stroopsFor } from "@skyjar/sdk";
import { Hono, type Context } from "hono";
import { badRequest, conflict, notFound } from "../errors";
import { LEAST_NGN, MOST_NGN, readPhone } from "../flows/airtime";
import { LEAST_USDC } from "../flows/incoming";
import type { Services } from "../services";

/** How long a wallet may take between asking what we offer and asking for the invoice. */
const OFFER_SECONDS = 10 * 60;
const LONGEST_NOTE = 140;

/**
 * Lightning addresses (LUD-06, LUD-12, LUD-16, LUD-21). A wallet asks twice:
 * first what we offer, then for an invoice of some amount. The price has to be
 * the same both times, so it travels in the second address, with our mark on it.
 */
export function lnurlRoutes({ config, chain, provider, names, rates, wallets, incomings, tickets }: Services) {
  const identifier = (name: string) => `${name}@${config.domain}`;

  /** Who a Lightning address pays: a name, a Stellar address, or a phone. */
  function whoIs(name: string) {
    const phone = readPhone(name);
    if (phone) return { phone };
    const typed = name.toUpperCase();
    const address = StrKey.isValidEd25519PublicKey(typed) || StrKey.isValidContract(typed) ? typed : names.find(name);
    if (!address) throw notFound(`Nobody on Skyjar is called ${name}.`);
    return { address };
  }

  /** What the invoice commits to. Has to come out the same both times. */
  function termsFor(name: string, rate: bigint): string {
    const who = whoIs(name);
    if (who.phone) return plainTerms(`Airtime for ${who.phone.number}`, identifier(name));
    const promised = { contract: chain.deployment.contract, receiver: who.address, msatPerUsdc: rate };
    return promiseTerms(`Pay ${name} on Skyjar`, promised, identifier(name));
  }

  return new Hono()
    .get("/.well-known/lnurlp/:name", (c) =>
      answer(c, async () => {
        const name = c.req.param("name").toLowerCase();
        const who = whoIs(name);
        if (who.address && !(await wallets.canHoldUsdc(who.address))) {
          throw conflict("This wallet cannot hold USDC yet.");
        }
        const rate = await incomings.receiverRate();
        const until = Math.floor(Date.now() / 1_000) + OFFER_SECONDS;
        const ngn = who.phone && (await rates.ngnPerUsdc());
        const least = ngn ? (BigInt(LEAST_NGN + 1) * STROOPS_PER_USDC) / ngn : LEAST_USDC;
        const most = ngn ? (BigInt(MOST_NGN) * STROOPS_PER_USDC) / ngn : provider.mostToDeliver();
        const sats = (stroops: bigint) => Number(msatFor(stroops, rate)) / 1_000;
        return {
          tag: "payRequest",
          callback: `${config.siteUrl}/lnurlp/${name}/${rate}.${until}.${tickets.mark(name, rate, until)}`,
          minSendable: Math.ceil(sats(least)) * 1_000,
          maxSendable: Math.floor(Math.min(sats(most), provider.ready().canTakeMsat / 1_000)) * 1_000,
          metadata: termsFor(name, rate),
          commentAllowed: LONGEST_NOTE,
        };
      }),
    )

    .get("/lnurlp/verify/:hash", (c) =>
      answer(c, async () => {
        const row = incomings.get(c.req.param("hash"));
        const settled = row.state === "settled";
        return { status: "OK", settled, preimage: settled ? row.preimage : null, pr: row.invoice };
      }),
    )

    .get("/lnurlp/:name/:ticket", (c) =>
      answer(c, async () => {
        const { name, ticket } = c.req.param();
        const [rate = "", until = "", mark = ""] = ticket.split(".");
        if (!tickets.matches(mark, name, rate, until)) throw badRequest("That is not an address we gave out.");
        if (Number(until) < Date.now() / 1_000) throw badRequest("That price has run out. Start again.");
        const msat = Number(c.req.query("amount"));
        if (!Number.isSafeInteger(msat) || msat <= 0) throw badRequest("Say how much, in millisatoshis.");

        const terms = termsFor(name, BigInt(rate));
        const who = whoIs(name);
        const row = who.phone
          ? await incomings.issueAirtime({ phone: who.phone, msat, terms, ngn: await nairaFor(msat, BigInt(rate)) })
          : await incomings.issue({
              receiver: who.address,
              msat,
              amount: stroopsFor(BigInt(msat), BigInt(rate)),
              terms,
              note: c.req.query("comment")?.slice(0, LONGEST_NOTE) ?? "",
            });
        const message = who.phone
          ? `₦${row.ngn!.toLocaleString("en")} of airtime went to ${who.phone.number}.`
          : `${name} got ${fromStroops(row.amount)} USDC.`;
        return {
          pr: row.invoice,
          routes: [],
          verify: `${config.siteUrl}/lnurlp/verify/${row.hash}`,
          successAction: { tag: "message", message },
        };
      }),
    );

  async function nairaFor(msat: number, rate: bigint): Promise<number> {
    return Number((BigInt(msat) * (await rates.ngnPerUsdc())) / rate);
  }
}

/** LNURL has its own way to say no, always with status 200. */
async function answer(c: Context, work: () => Promise<object>): Promise<Response> {
  try {
    return c.json(await work());
  } catch (error) {
    if (!(error instanceof SkyjarError)) console.error(error);
    const reason = error instanceof SkyjarError ? error.message : "Something went wrong. Try again in a moment.";
    return c.json({ status: "ERROR", reason });
  }
}
