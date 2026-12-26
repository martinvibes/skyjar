/**
 * Skyjar client.
 *
 *   const skyjar = new Skyjar({ apiUrl: "http://localhost:8788" });
 *   await skyjar.pay("alice@wallet.example", { amountUsdc: "5", signer });
 *   const link = await skyjar.createLink({ amountUsdc: "20", signer });
 *   const wallet = skyjar.lightningWallet({ signer, maxUsdcPerPayment: "1" });
 *   await wallet.payInvoice(invoiceFromAny402);
 */
import { Address, Asset, BASE_FEE, Keypair, Operation, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { keypairSigner, type SkyjarSigner } from "./signer";
import type {
  CashoutOptions,
  CashoutRequest,
  ClaimableLink,
  Payment,
  PaymentLink,
  Quote,
  ResolveResult,
  SkyjarConfig,
  Topup,
} from "./types";

export interface SkyjarOptions {
  /** Base URL of the Skyjar API. Default http://localhost:8788 */
  apiUrl?: string;
  /** Custom fetch (tests, proxies). */
  fetch?: typeof fetch;
}

export interface PayOptions {
  signer: SkyjarSigner | Keypair;
  /** Required when paying a Lightning address, cashtag or LNURL. */
  amountUsdc?: string;
  /** Refuse if the quoted total (amount + fee) exceeds this many USDC. */
  maxUsdc?: string;
  /** Wait until the payment is paid or refunded. Default true. */
  wait?: boolean;
  timeoutMs?: number;
}

export interface LightningWallet {
  /** `<name>@<domain>`: a Lightning address that settles to the signer's Stellar account. */
  address(name?: string): Promise<string>;
  /** Pay any BOLT11 invoice from the signer's USDC. Enforces maxUsdcPerPayment. */
  payInvoice(invoice: string, opts?: { maxUsdc?: string }): Promise<Payment>;
}

const usdc = (s: string) => Math.round(Number(s) * 1e7);

export class Skyjar {
  readonly apiUrl: string;
  private readonly _fetch: typeof fetch;
  private _config?: SkyjarConfig;

  constructor(opts: SkyjarOptions = {}) {
    this.apiUrl = (opts.apiUrl ?? "http://localhost:8788").replace(/\/$/, "");
    this._fetch = opts.fetch ?? fetch;
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this._fetch(`${this.apiUrl}${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new SkyjarError(res.status, data.error ?? `request failed (${res.status})`);
    return data;
  }

  async config(): Promise<SkyjarConfig> {
    if (!this._config) this._config = await this.call<SkyjarConfig>("GET", "/v1/config");
    return this._config;
  }

  resolve(input: string, opts: { amountUsdc?: string } = {}): Promise<ResolveResult> {
    return this.call("POST", "/v1/resolve", { input, amountUsdc: opts.amountUsdc });
  }

  quote(input: string, opts: { amountUsdc?: string } = {}): Promise<Quote> {
    return this.call("POST", "/v1/quotes", { input, amountUsdc: opts.amountUsdc });
  }

  /** Pay a BOLT11 invoice, Lightning address, cashtag or LNURL with USDC. */
  async pay(input: string, opts: PayOptions): Promise<Payment> {
    const signer = toSigner(opts.signer);
    const payer = signer.publicKey();
    const quote = await this.quote(input, { amountUsdc: opts.amountUsdc });
    if (opts.maxUsdc && usdc(quote.total) > usdc(opts.maxUsdc)) {
      throw new SkyjarError(400, `quote total ${quote.total} USDC exceeds maxUsdc ${opts.maxUsdc}`);
    }
    const cfg = await this.config();
    const created = await this.call<Payment & { xdr: string }>("POST", "/v1/payments", { quoteId: quote.id, payer });
    const signedXdr = await signPayTx(created.xdr, signer, payer, {
      networkPassphrase: cfg.networkPassphrase,
      rpcUrl: cfg.rpcUrl,
    });
    const submitted = await this.call<Payment>("POST", `/v1/payments/${created.id}/submit`, { xdr: signedXdr });
    if (opts.wait === false) return submitted;
    return this.waitForPayment(created.id, opts.timeoutMs ?? 120_000);
  }

  getPayment(id: string): Promise<Payment> {
    return this.call("GET", `/v1/payments/${id}`);
  }

  async waitForPayment(id: string, timeoutMs = 120_000): Promise<Payment> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const p = await this.getPayment(id);
      if (p.state === "paid" || p.state === "refunded" || p.state === "failed") return p;
      if (Date.now() > deadline) throw new SkyjarError(408, `payment ${id} still ${p.state} after ${timeoutMs}ms`);
      await sleep(1500);
    }
  }

  /** Create a payment link for any receiver address. */
  request(opts: { receiver: string; amountUsdc: string; memo?: string }): Promise<PaymentLink> {
    return this.call("POST", "/v1/requests", opts);
  }

  getRequest(id: string): Promise<PaymentLink> {
    return this.call("GET", `/v1/requests/${id}`);
  }

  /**
   * Create a payment link for yourself. The secret that unlocks the USDC is
   * generated here and never sent to the server; only its hash is.
   */
  async createLink(opts: { signer: SkyjarSigner | Keypair; amountUsdc: string; memo?: string }): Promise<ClaimableLink> {
    const signer = toSigner(opts.signer);
    const secretBytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(secretBytes);
    const secret = bytesToHex(secretBytes);
    const paymentHash = bytesToHex(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", secretBytes)));
    const created = await this.request({ receiver: signer.publicKey(), amountUsdc: opts.amountUsdc, memo: opts.memo });
    const withInvoice = await this.call<PaymentLink>("POST", `/v1/requests/${created.id}/invoice`, { paymentHash });
    return {
      ...withInvoice,
      secret,
      claim: () => this.claimLink(withInvoice.id, secret),
    };
  }

  /**
   * Pay a payment link with USDC on Stellar. The signer's USDC goes into a
   * hashlock escrow that the receiver unlocks with their secret; if they
   * never claim, it returns to the signer after the deadline.
   */
  async escrowLink(id: string, opts: { signer: SkyjarSigner | Keypair }): Promise<PaymentLink> {
    const signer = toSigner(opts.signer);
    const payer = signer.publicKey();
    const cfg = await this.config();
    const { xdr } = await this.call<{ xdr: string }>("POST", `/v1/requests/${id}/escrow-tx`, { payer });
    const signed = await signPayTx(xdr, signer, payer, { networkPassphrase: cfg.networkPassphrase, rpcUrl: cfg.rpcUrl });
    return this.call<PaymentLink>("POST", `/v1/requests/${id}/escrow-submit`, { xdr: signed });
  }

  claimLink(id: string, secret: string): Promise<PaymentLink> {
    return this.call("POST", `/v1/requests/${id}/claim`, { secret });
  }

  /**
   * Catch-the-cheat: with the receipt (invoice + revealed preimage + terms),
   * anyone can make the contract pay the receiver what they are owed plus a
   * 10% bonus from the provider's deposit, if the provider never delivered.
   */
  claimUnpaid(opts: { invoice: string; preimage: string; terms: string; receiver: string }): Promise<{ txHash: string; paid: string }> {
    return this.call("POST", "/v1/claim-unpaid", opts);
  }

  topUp(opts: { phone: string; amountNgn: number }): Promise<Topup> {
    return this.call("POST", "/v1/topups", opts);
  }

  cashoutOptions(): Promise<CashoutOptions> {
    return this.call("GET", "/v1/cashout/options");
  }

  /** Paycrest cash-out. Returns 501 while it is in the works. */
  cashout(req: CashoutRequest): Promise<{ status: string; message: string }> {
    return this.call("POST", "/v1/cashout", req);
  }

  verifyLock(hash: string) {
    return this.call<{ lock: unknown }>("GET", `/v1/verify/lock/${hash}`);
  }
  verifyPayment(hash: string) {
    return this.call<{ payment: unknown }>("GET", `/v1/verify/payment/${hash}`);
  }
  verifyDelivery(hash: string) {
    return this.call<{ delivery: unknown }>("GET", `/v1/verify/delivery/${hash}`);
  }

  /**
   * Sandbox faucet: give an address test USDC on testnet. Creates the account
   * with friendbot if needed, adds the USDC trustline (signed by the signer),
   * then asks the API to mint.
   */
  async sandboxFund(opts: { signer: SkyjarSigner | Keypair; usdc?: string }): Promise<{ address: string; usdc: string; txHash: string }> {
    const signer = toSigner(opts.signer);
    const address = signer.publicKey();
    const cfg = await this.config();
    const server = new rpc.Server(cfg.rpcUrl, { allowHttp: cfg.rpcUrl.startsWith("http://") });
    let account = await server.getAccount(address).catch(() => null);
    if (!account) {
      await this.call("POST", "/v1/sandbox/fund-xlm", { address });
      for (let i = 0; i < 20 && !account; i++) {
        await sleep(1000);
        account = await server.getAccount(address).catch(() => null);
      }
      if (!account) throw new SkyjarError(502, "friendbot did not fund the account");
    }
    const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: cfg.networkPassphrase })
      .addOperation(Operation.changeTrust({ asset: new Asset("USDC", cfg.usdcIssuer), limit: "922337203685.4775807" }))
      .setTimeout(60)
      .build();
    const signed = await signer.signTransaction(tx.toXDR(), cfg.networkPassphrase);
    const sent = await server.sendTransaction(TransactionBuilder.fromXDR(signed, cfg.networkPassphrase));
    if (sent.status === "ERROR") throw new SkyjarError(502, `trustline transaction failed: ${JSON.stringify(sent.errorResult)}`);
    for (let i = 0; i < 40; i++) {
      const res = await server.getTransaction(sent.hash);
      if (res.status === rpc.Api.GetTransactionStatus.SUCCESS) break;
      if (res.status === rpc.Api.GetTransactionStatus.FAILED) throw new SkyjarError(502, "trustline transaction failed");
      await sleep(1200);
    }
    return this.call("POST", "/v1/sandbox/faucet", { address, usdc: opts.usdc ?? "100" });
  }

  /** `<name>@<domain>` Lightning address for the configured domain. */
  async lightningAddress(name: string): Promise<string> {
    const cfg = await this.config();
    return `${name}@${cfg.domain}`;
  }

  /**
   * A Lightning wallet backed by the signer's Stellar USDC. Give this to an
   * agent or an x402 client that expects a Lightning payer.
   */
  lightningWallet(opts: { signer: SkyjarSigner | Keypair; maxUsdcPerPayment?: string }): LightningWallet {
    const signer = toSigner(opts.signer);
    return {
      address: (name = signer.publicKey()) => this.lightningAddress(name),
      payInvoice: (invoice, o = {}) =>
        this.pay(invoice, {
          signer,
          maxUsdc: o.maxUsdc ?? opts.maxUsdcPerPayment,
        }),
    };
  }
}

export class SkyjarError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "SkyjarError";
  }
}

function toSigner(s: SkyjarSigner | Keypair): SkyjarSigner {
  // Duck-type rather than `instanceof`: a Keypair may come from another copy
  // of @stellar/stellar-sdk (e.g. the app's own dependency tree).
  return typeof (s as SkyjarSigner).signTransaction === "function" ? (s as SkyjarSigner) : keypairSigner(s as Keypair);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

/**
 * Sign the provider-built `pay` transaction: every authorization entry
 * addressed to the payer is signed with authorizeEntry (scoped to this
 * contract call, expiring soon).
 *
 * The envelope itself is NOT signed by the payer: Stellar only accepts
 * envelope signatures from signers of the source account, and the source is
 * the provider. The provider co-signs the final envelope when it submits.
 */
export async function signPayTx(
  envelopeXdr: string,
  signer: SkyjarSigner,
  payer: string,
  net: { networkPassphrase: string; rpcUrl: string; validUntilLedgerSeq?: number },
): Promise<string> {
  const tx = TransactionBuilder.fromXDR(envelopeXdr, net.networkPassphrase);
  const raw = (tx as unknown as { tx: xdr.Transaction }).tx;
  const body = raw.operations()[0].body();
  if (body.switch().name !== "invokeHostFunction") {
    throw new Error("unexpected transaction: not a contract call");
  }
  const ihf = body.invokeHostFunctionOp();
  let validUntil = net.validUntilLedgerSeq;
  if (!validUntil) {
    const server = new rpc.Server(net.rpcUrl, { allowHttp: net.rpcUrl.startsWith("http://") });
    validUntil = (await server.getLatestLedger()).sequence + 120;
  }
  const signed: xdr.SorobanAuthorizationEntry[] = [];
  for (const entry of ihf.auth()) {
    const creds = entry.credentials();
    if (creds.switch().name === "sorobanCredentialsAddress") {
      const addr = Address.fromScAddress(creds.address().address()).toString();
      if (addr === payer) {
        signed.push(await signer.signAuthEntry(entry, validUntil, net.networkPassphrase));
        continue;
      }
    }
    signed.push(entry);
  }
  ihf.auth(signed);
  return tx.toXDR();
}
