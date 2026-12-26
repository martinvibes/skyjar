/**
 * HTTP surface of Skyjar. Every route is thin: validate input, call one
 * module, return JSON. State changes that depend on the Lightning node are
 * completed by the watcher (see watcher.ts), so routes return quickly and
 * clients poll the record.
 */
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { cashoutOptions, cashoutResult } from "./cashout";
import { config } from "./config";
import { decodeLnurl, encodeTerms, lnurlpResponse, resolveLnurlName, sha256Hex, termsHash } from "./lnurl";
import { providerClient } from "./provider";
import { feeOn, getRate, invoiceFromLnurlp, stroopsToUsdc, usdcForMsat, usdcToStroops } from "./quotes";
import { resolveInput, routeOf } from "./resolve";
import {
  buildEscrowTx,
  buildPayTx,
  contractWrites,
  getDelivery,
  getLock,
  getPayment,
  getProvider,
  invokeAsProvider,
  mintTestUsdc,
  parseInvoice,
  providerAddress,
  sc,
  submitSignedXdr,
  usdcBalance,
} from "./stellar";
import { addEvent, db, newId, type PaymentRecord, type Quote, type RequestRecord } from "./store";
import { buyAirtime } from "./topups";
import { startWatcher } from "./watcher";

export const app = new Hono();
app.use("*", cors());

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const unix = () => Math.floor(Date.now() / 1000);

function parseBody<T>(schema: z.ZodType<T>, raw: unknown): T {
  const res = schema.safeParse(raw);
  if (!res.success) {
    throw new HttpError(400, res.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  }
  return res.data;
}

const G_ADDRESS = /^G[A-Z2-7]{55}$/;
const HEX32 = /^[0-9a-f]{64}$/i;

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status as 400);
  console.error(err);
  return c.json({ error: err.message ?? "internal error" }, 500);
});

app.notFound((c) => c.json({ error: "not found" }, 404));

// ---- Meta -------------------------------------------------------------------

app.get("/health", async (c) => {
  let provider: { ok: boolean; node_id?: string; error?: string };
  try {
    provider = await providerClient.health();
  } catch (err) {
    provider = { ok: false, error: (err as Error).message };
  }
  return c.json({
    ok: true,
    service: "skyjar-api",
    contractId: config.contractId,
    provider,
  });
});

app.get("/v1/config", (c) =>
  c.json({
    contractId: config.contractId,
    tokenId: config.tokenId,
    usdcIssuer: config.usdcIssuer,
    networkPassphrase: config.networkPassphrase,
    rpcUrl: config.rpcUrl,
    domain: config.domain,
    publicUrl: config.publicUrl,
    provider: {
      name: config.provider.name,
      address: config.provider.stellarSecret ? providerAddress() : null,
      feeBps: config.provider.feeBps,
      bondUsdc: config.provider.bondUsdc,
      deadlineSeconds: config.provider.deadlineSeconds,
    },
    quoteTtlSeconds: config.quoteTtlSeconds,
    topup: { mode: config.topup.mode },
    cashout: { mode: config.cashout.mode, partner: "Paycrest" },
  }),
);

app.get("/v1/provider", async (c) => {
  const address = providerAddress();
  const [onchain, node] = await Promise.all([getProvider(address), providerClient.node().catch((e) => ({ error: (e as Error).message }))]);
  return c.json({
    address,
    registered: onchain !== null,
    deposit: onchain ? stroopsToUsdc(onchain.deposit) : "0",
    leaveAfter: onchain ? Number(onchain.leave_after) : null,
    node,
  });
});

app.get("/v1/events", (c) => {
  const after = Number(c.req.query("after") ?? 0);
  return c.json({ events: db.events.after(Number.isFinite(after) ? after : 0) });
});

// ---- Resolve + quote --------------------------------------------------------

const resolveSchema = z.object({
  input: z.string().min(1).max(4096),
  amountUsdc: z.string().regex(/^\d+(\.\d{1,7})?$/).optional(),
});

async function invoiceFromInput(input: string, amountUsdc?: string): Promise<{ invoice: string }> {
  const r = resolveInput(input);
  switch (r.kind) {
    case "invoice":
      return { invoice: r.invoice };
    case "lightning_address":
    case "cashtag": {
      if (!amountUsdc) throw new HttpError(400, "amountUsdc is required to pay a Lightning address or cashtag");
      const rate = await getRate();
      const msat = Number((usdcToStroops(amountUsdc) * BigInt(rate.msatPerUsdc)) / 10_000_000n);
      const invoice = await invoiceFromLnurlp(r.address, Math.max(1000, msat));
      return { invoice };
    }
    case "lnurl": {
      let url: string;
      try {
        url = decodeLnurl(r.url);
      } catch (err) {
        throw new HttpError(400, (err as Error).message);
      }
      const meta = (await fetch(url, { signal: AbortSignal.timeout(8000) }).then((x) => x.json())) as {
        tag?: string;
        callback?: string;
        minSendable?: number;
        maxSendable?: number;
        pr?: string;
      };
      if (meta.pr) return { invoice: meta.pr };
      if (meta.tag === "payRequest" && meta.callback) {
        if (!amountUsdc) throw new HttpError(400, "amountUsdc is required for this LNURL");
        const rate = await getRate();
        const msat = Math.max(1000, Number((usdcToStroops(amountUsdc) * BigInt(rate.msatPerUsdc)) / 10_000_000n));
        const res = (await fetch(`${meta.callback}${meta.callback.includes("?") ? "&" : "?"}amount=${msat}`).then((x) => x.json())) as {
          pr?: string;
          reason?: string;
        };
        if (!res.pr) throw new HttpError(502, res.reason ?? "LNURL callback returned no invoice");
        return { invoice: res.pr };
      }
      throw new HttpError(400, "unsupported LNURL");
    }
    case "stellar_address":
    case "stellar_name":
      throw new HttpError(422, "this is a Stellar address: send USDC to it directly, or ask the receiver for a Skyjar payment link");
    case "phone":
      throw new HttpError(422, "this is a phone number: use POST /v1/topups to buy airtime");
    case "bitcoin_address":
      throw new HttpError(422, "on-chain Bitcoin addresses are not supported; ask for a Lightning invoice");
    default:
      throw new HttpError(400, "could not understand that input");
  }
}

async function buildQuote(invoice: string): Promise<Quote> {
  const info = await parseInvoice(invoice);
  const msat = Number(info.msat);
  if (msat <= 0) throw new HttpError(400, "invoice has no amount");
  const expiry = Number(info.timestamp + info.expiry);
  if (expiry <= unix()) throw new HttpError(400, "invoice has expired");
  const provider = providerAddress();
  const registered = await getProvider(provider);
  if (!registered) throw new HttpError(503, "provider is not registered on the contract");
  const rate = await getRate();
  const usdcBase = usdcForMsat(msat, rate.msatPerUsdc);
  const fee = feeOn(usdcBase);
  const q: Quote = {
    id: newId("q"),
    kind: "invoice",
    invoice,
    paymentHash: Buffer.from(info.payment_hash).toString("hex"),
    msat,
    usdcBase: usdcBase.toString(),
    fee: fee.toString(),
    total: (usdcBase + fee).toString(),
    bond: usdcToStroops(config.provider.bondUsdc).toString(),
    rate: rate.msatPerUsdc,
    rateSource: rate.source,
    provider,
    createdAt: unix(),
    expiresAt: unix() + config.quoteTtlSeconds,
  };
  return db.quotes.put(q);
}

app.post("/v1/resolve", async (c) => {
  const { input, amountUsdc } = parseBody(resolveSchema, await c.req.json());
  const resolved = resolveInput(input);
  const route = routeOf(resolved);
  if (route !== "lightning") {
    return c.json({ route, resolved, quote: null });
  }
  const { invoice } = await invoiceFromInput(input, amountUsdc);
  const quote = await buildQuote(invoice);
  return c.json({ route, resolved, quote: quoteView(quote) });
});

app.post("/v1/quotes", async (c) => {
  const { input, amountUsdc } = parseBody(resolveSchema, await c.req.json());
  const { invoice } = await invoiceFromInput(input, amountUsdc);
  const quote = await buildQuote(invoice);
  return c.json(quoteView(quote));
});

function quoteView(q: Quote) {
  return {
    id: q.id,
    invoice: q.invoice,
    paymentHash: q.paymentHash,
    msat: q.msat,
    usdcBase: stroopsToUsdc(q.usdcBase),
    fee: stroopsToUsdc(q.fee),
    total: stroopsToUsdc(q.total),
    bond: stroopsToUsdc(q.bond),
    rate: q.rate,
    rateSource: q.rateSource,
    provider: q.provider,
    expiresAt: q.expiresAt,
  };
}

// ---- Payments: USDC out -> Lightning paid -------------------------------------

const paymentSchema = z.object({ quoteId: z.string().min(1), payer: z.string().regex(G_ADDRESS) });

app.post("/v1/payments", async (c) => {
  const { quoteId, payer } = parseBody(paymentSchema, await c.req.json());
  const quote = db.quotes.get(quoteId);
  if (!quote) throw new HttpError(404, "quote not found");
  if (quote.expiresAt < unix()) throw new HttpError(400, "quote expired; request a new one");
  const existing = db.payments.byHash(quote.paymentHash);
  if (existing && existing.state !== "refunded" && existing.state !== "failed") {
    throw new HttpError(409, `this invoice already has a payment (${existing.id}, ${existing.state})`);
  }
  const deadline = unix() + config.provider.deadlineSeconds;
  const { xdr } = await buildPayTx({
    payer,
    amount: BigInt(quote.usdcBase),
    bond: BigInt(quote.bond),
    invoice: quote.invoice,
    deadline,
  });
  const rec: PaymentRecord = {
    id: newId("p"),
    quoteId,
    payer,
    provider: quote.provider,
    paymentHash: quote.paymentHash,
    invoice: quote.invoice,
    amount: quote.usdcBase,
    bond: quote.bond,
    deadline,
    state: "awaiting_signature",
    txXdr: xdr,
  };
  db.payments.put(rec);
  addEvent("payment.created", rec.id, `${stroopsToUsdc(quote.total)} USDC`);
  return c.json({ ...paymentView(rec), xdr, fee: quote.fee, total: quote.total });
});

function paymentView(p: PaymentRecord) {
  return {
    id: p.id,
    paymentHash: p.paymentHash,
    payer: p.payer,
    provider: p.provider,
    amount: stroopsToUsdc(p.amount),
    bond: stroopsToUsdc(p.bond),
    deadline: p.deadline,
    state: p.state,
    txHash: p.txHash,
    claimTxHash: p.claimTxHash,
    refundTxHash: p.refundTxHash,
    error: p.error,
  };
}

app.get("/v1/payments/:id", (c) => {
  const p = db.payments.get(c.req.param("id"));
  if (!p) throw new HttpError(404, "payment not found");
  return c.json(paymentView(p));
});

app.post("/v1/payments/:id/submit", async (c) => {
  const p = db.payments.get(c.req.param("id"));
  if (!p) throw new HttpError(404, "payment not found");
  if (p.state !== "awaiting_signature") throw new HttpError(409, `payment is ${p.state}`);
  const { xdr } = parseBody(z.object({ xdr: z.string().min(10) }), await c.req.json());
  const res = await submitSignedXdr(xdr);
  p.txHash = res.txHash;
  p.state = "paying";
  db.payments.put(p);
  addEvent("payment.locked", p.id, res.txHash);
  void payInBackground(p);
  return c.json(paymentView(p));
});

async function payInBackground(p: PaymentRecord): Promise<void> {
  try {
    await providerClient.pay(p.invoice);
    addEvent("payment.paying", p.id, p.paymentHash);
  } catch (err) {
    // The node refused the payment outright: unlock the payer's USDC now.
    p.error = (err as Error).message;
    try {
      const r = await contractWrites.cancelPayment(p.paymentHash);
      p.refundTxHash = r.txHash;
    } catch (e) {
      p.error += `; cancel_payment: ${(e as Error).message}`;
    }
    p.state = "refunded";
    db.payments.put(p);
    addEvent("payment.failed", p.id, p.error);
  }
}

/** Anyone can call this after the deadline if the payment is still unresolved. */
app.post("/v1/payments/:id/refund", async (c) => {
  const p = db.payments.get(c.req.param("id"));
  if (!p) throw new HttpError(404, "payment not found");
  if (p.state === "paid" || p.state === "refunded") throw new HttpError(409, `payment is ${p.state}`);
  if (unix() < p.deadline) throw new HttpError(400, "deadline has not passed yet");
  const res = await invokeAsProvider("refund_payment", [sc.hash32(p.paymentHash)]);
  p.state = "refunded";
  p.refundTxHash = res.txHash;
  db.payments.put(p);
  addEvent("payment.refunded", p.id, res.txHash);
  return c.json(paymentView(p));
});

// ---- Payment links: locked USDC paid by Lightning -----------------------------

const requestSchema = z.object({
  receiver: z.string().regex(G_ADDRESS),
  amountUsdc: z.string().regex(/^\d+(\.\d{1,7})?$/),
  memo: z.string().max(140).optional(),
});

function requestView(r: RequestRecord) {
  return {
    id: r.id,
    url: `${config.publicUrl.replace(/\/$/, "")}/pay/${r.id}`,
    receiver: r.receiver,
    amount: stroopsToUsdc(r.amount),
    memo: r.memo,
    state: r.state,
    paymentHash: r.paymentHash,
    invoice: r.invoice,
    lockDeadline: r.lockDeadline,
    lockTxHash: r.lockTxHash,
    claimTxHash: r.claimTxHash,
    paidVia: r.paidVia,
    createdAt: r.createdAt,
  };
}

app.post("/v1/requests", async (c) => {
  const body = parseBody(requestSchema, await c.req.json());
  const amount = usdcToStroops(body.amountUsdc);
  if (amount <= 0n) throw new HttpError(400, "amount must be positive");
  const rec: RequestRecord = {
    id: newId("r"),
    receiver: body.receiver,
    amount: amount.toString(),
    memo: body.memo ?? "",
    state: "awaiting_invoice",
    createdAt: unix(),
  };
  db.requests.put(rec);
  addEvent("request.created", rec.id, `${body.amountUsdc} USDC`);
  return c.json(requestView(rec));
});

app.get("/v1/requests/:id", (c) => {
  const r = db.requests.get(c.req.param("id"));
  if (!r) throw new HttpError(404, "request not found");
  return c.json(requestView(r));
});

app.post("/v1/requests/:id/invoice", async (c) => {
  const r = db.requests.get(c.req.param("id"));
  if (!r) throw new HttpError(404, "request not found");
  if (r.state !== "awaiting_invoice") throw new HttpError(409, `request is ${r.state}`);
  const { paymentHash } = parseBody(z.object({ paymentHash: z.string().regex(HEX32) }), await c.req.json());
  const hash = paymentHash.toLowerCase();
  const rate = await getRate();
  const msat = Number((BigInt(r.amount) * BigInt(rate.msatPerUsdc) + 9_999_999n) / 10_000_000n);
  const description = r.memo || `Skyjar payment link ${r.id}`;
  const { invoice } = await providerClient.holdInvoice(hash, Math.max(1000, msat), description, 3600);
  r.paymentHash = hash;
  r.invoice = invoice;
  r.claimableAmountMsat = msat;
  r.state = "awaiting_payment";
  db.requests.put(r);
  addEvent("request.invoice", r.id, hash);
  return c.json(requestView(r));
});

/**
 * A Stellar payer paying a link with USDC: the payer's USDC goes into a
 * hashlock escrow. Returns the transaction for the payer to authorize.
 */
app.post("/v1/requests/:id/escrow-tx", async (c) => {
  const r = db.requests.get(c.req.param("id"));
  if (!r) throw new HttpError(404, "request not found");
  if (!r.paymentHash) throw new HttpError(409, "the receiver has not created this link's invoice yet");
  if (r.state !== "awaiting_payment" && r.state !== "awaiting_invoice") throw new HttpError(409, `request is ${r.state}`);
  const { payer } = parseBody(z.object({ payer: z.string().regex(G_ADDRESS) }), await c.req.json());
  const deadline = unix() + 3600;
  const { xdr } = await buildEscrowTx({ payer, receiver: r.receiver, amount: BigInt(r.amount), hashHex: r.paymentHash, deadline });
  r.escrowDeadline = deadline;
  db.requests.put(r);
  return c.json({ id: r.id, xdr, deadline, amount: stroopsToUsdc(r.amount) });
});

app.post("/v1/requests/:id/escrow-submit", async (c) => {
  const r = db.requests.get(c.req.param("id"));
  if (!r) throw new HttpError(404, "request not found");
  if (r.state !== "awaiting_payment" && r.state !== "awaiting_invoice") throw new HttpError(409, `request is ${r.state}`);
  const { xdr } = parseBody(z.object({ xdr: z.string().min(10) }), await c.req.json());
  const res = await submitSignedXdr(xdr);
  r.state = "locked";
  r.lockTxHash = res.txHash;
  r.lockDeadline = r.escrowDeadline ?? unix() + 3600;
  r.paidVia = "escrow";
  db.requests.put(r);
  addEvent("request.escrowed", r.id, res.txHash);
  return c.json(requestView(r));
});

app.post("/v1/requests/:id/claim", async (c) => {
  const r = db.requests.get(c.req.param("id"));
  if (!r) throw new HttpError(404, "request not found");
  const { secret } = parseBody(z.object({ secret: z.string().regex(HEX32) }), await c.req.json());
  const preimage = secret.toLowerCase();
  if (!r.paymentHash || sha256Hex(Buffer.from(preimage, "hex")) !== r.paymentHash) {
    throw new HttpError(400, "secret does not match this payment's hash");
  }
  if (r.state !== "locked") throw new HttpError(409, `request is ${r.state}; the payer's payment has not locked funds yet`);
  const res = await contractWrites.claim(preimage);
  r.state = "claimed";
  r.claimTxHash = res.txHash;
  db.requests.put(r);
  addEvent("request.claimed", r.id, res.txHash);
  if (r.paidVia !== "escrow") {
    try {
      await providerClient.claimHeld(r.paymentHash, r.claimableAmountMsat ?? 0, preimage);
    } catch (err) {
      // The receiver already has their USDC; a failed Lightning settle just
      // means the payer's Lightning payment is returned to them.
      addEvent("request.settle_failed", r.id, (err as Error).message);
    }
  }
  return c.json(requestView(r));
});

// ---- Instant Lightning address: <name>@<domain> -------------------------------

app.get("/.well-known/lnurlp/:name", (c) => {
  const name = c.req.param("name");
  if (!resolveLnurlName(name)) throw new HttpError(404, "unknown name");
  return c.json(lnurlpResponse(name));
});

app.get("/lnurlp/:name/callback", async (c) => {
  const name = c.req.param("name");
  const target = resolveLnurlName(name);
  if (!target) throw new HttpError(404, "unknown name");
  const amount = Number(c.req.query("amount"));
  if (!Number.isFinite(amount) || amount < 1000) {
    return c.json({ status: "ERROR", reason: "amount (msat) is required and must be at least 1000" });
  }
  if (target.kind === "phone") {
    return c.json({ status: "ERROR", reason: "airtime over a Lightning address is not enabled yet; use POST /v1/topups" });
  }
  const rate = await getRate();
  const owed = usdcForMsat(amount, rate.msatPerUsdc);
  const terms = encodeTerms(target.receiver, rate.msatPerUsdc);
  const { invoice, payment_hash } = await providerClient.instantInvoice(amount, termsHash(terms), 3600);
  const hash = payment_hash.toLowerCase();
  db.instants.put({
    paymentHash: hash,
    receiver: target.receiver,
    msat: amount,
    amount: owed.toString(),
    terms,
    state: "awaiting_payment",
    createdAt: unix(),
  });
  addEvent("instant.invoice", hash, `${name} ${amount} msat`);
  return c.json({ pr: invoice, routes: [] });
});

// ---- Verification helpers -----------------------------------------------------

/** JSON replacer: contract values come back as bigint and bytes. */
function plain(v: unknown): unknown {
  return JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));
}

app.get("/v1/verify/lock/:hash", async (c) => {
  const lock = await getLock(c.req.param("hash"));
  return c.json({ lock: plain(lock) });
});
app.get("/v1/verify/payment/:hash", async (c) => {
  const payment = await getPayment(c.req.param("hash"));
  return c.json({ payment: plain(payment) });
});
app.get("/v1/verify/delivery/:hash", async (c) => {
  const delivery = await getDelivery(c.req.param("hash"));
  return c.json({ delivery: plain(delivery) });
});

// ---- Wallet helpers (testnet convenience) ---------------------------------------

app.get("/v1/wallet/:address", async (c) => {
  const address = c.req.param("address");
  if (!G_ADDRESS.test(address)) throw new HttpError(400, "not a Stellar address");
  let stroops: bigint;
  try {
    stroops = await usdcBalance(address);
  } catch {
    // No trustline yet (or unfunded account): the balance is zero.
    stroops = 0n;
  }
  return c.json({ address, usdc: stroopsToUsdc(stroops) });
});

/** Create a brand-new testnet account with friendbot (10000 XLM) so it can hold a trustline. */
app.post("/v1/sandbox/fund-xlm", async (c) => {
  const { address } = parseBody(z.object({ address: z.string().regex(G_ADDRESS) }), await c.req.json());
  const res = await fetch(`https://friendbot.stellar.org?addr=${address}`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok && res.status !== 400) throw new HttpError(502, `friendbot returned ${res.status}`);
  return c.json({ address, funded: true });
});

const faucetSchema = z.object({ address: z.string().regex(G_ADDRESS), usdc: z.string().regex(/^\d+(\.\d{1,7})?$/).optional() });

app.post("/v1/sandbox/faucet", async (c) => {
  const { address, usdc } = parseBody(faucetSchema, await c.req.json());
  if (!config.issuerSecret) throw new HttpError(503, "faucet is disabled: set SKYJAR_ISSUER_SECRET on the API");
  const amount = usdcToStroops(usdc ?? "100");
  if (amount <= 0n || amount > usdcToStroops("10000")) throw new HttpError(400, "faucet amount must be between 0 and 10,000 USDC");
  const { txHash } = await mintTestUsdc(address, amount);
  addEvent("sandbox.faucet", address, `${stroopsToUsdc(amount)} USDC ${txHash}`);
  return c.json({ address, usdc: stroopsToUsdc(amount), txHash });
});

// ---- Catch the cheat: claim_unpaid ------------------------------------------------

const claimUnpaidSchema = z.object({
  invoice: z.string().min(20),
  preimage: z.string().regex(HEX32),
  terms: z.string().min(10),
  receiver: z.string().regex(G_ADDRESS),
});

/**
 * Anyone holding the receipt (the invoice + its revealed preimage) can call
 * this when a provider collected the Lightning payment and never delivered.
 * The contract pays the receiver what they are owed plus a 10% bonus out of
 * the provider's deposit. The provider account pays the network fee.
 */
app.post("/v1/claim-unpaid", async (c) => {
  const body = parseBody(claimUnpaidSchema, await c.req.json());
  const res = await invokeAsProvider("claim_unpaid", [
    sc.bytes(Buffer.from(body.invoice, "utf8")),
    sc.hash32(body.preimage),
    sc.bytes(Buffer.from(body.terms, "utf8")),
    sc.addr(body.receiver),
  ]);
  addEvent("claim_unpaid", body.receiver, res.txHash);
  return c.json({ txHash: res.txHash, paid: stroopsToUsdcSafe(res.value) });
});

function stroopsToUsdcSafe(v: unknown): string {
  try {
    return stroopsToUsdc(BigInt(v as string | number | bigint));
  } catch {
    return String(v);
  }
}

// ---- Airtime (simulated) --------------------------------------------------------

const topupSchema = z.object({
  phone: z.string().min(5).max(20),
  amountNgn: z.number().int().min(50).max(50_000),
});

app.post("/v1/topups", async (c) => {
  const body = parseBody(topupSchema, await c.req.json());
  const resolved = resolveInput(body.phone);
  if (resolved.kind !== "phone") throw new HttpError(400, "not a valid phone number");
  const { record, usdc, rateNgnPerUsd } = buyAirtime(resolved.phone, resolved.e164, body.amountNgn);
  return c.json({ ...record, usdc: stroopsToUsdc(usdc), rateNgnPerUsd });
});

// ---- Cash out (Paycrest, in the works) ------------------------------------------

app.get("/v1/cashout/options", (c) => c.json(cashoutOptions()));

const cashoutSchema = z.object({
  amountUsdc: z.string().regex(/^\d+(\.\d{1,7})?$/),
  currency: z.string().length(3),
  beneficiary: z.object({ name: z.string().min(1), account: z.string().min(1), institution: z.string().min(1) }),
});

app.post("/v1/cashout", async (c) => {
  const body = parseBody(cashoutSchema, await c.req.json());
  const res = cashoutResult(body);
  return c.json(res.body, res.httpStatus as 501);
});

// ---- Boot -----------------------------------------------------------------------

export function bootWatcher(): () => void {
  return startWatcher();
}
