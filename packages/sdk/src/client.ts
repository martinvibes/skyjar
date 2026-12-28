import type {
  Account,
  Activity,
  CashOut,
  Incoming,
  InvoiceRequest,
  NewPayment,
  OwnPayLink,
  PayLink,
  Payment,
  PaymentRequest,
  Recipient,
  Status,
} from "./api";
import { StrKey } from "@stellar/stellar-sdk";
import { toBase64, toHex } from "./bytes";
import { calls, type Call } from "./calls";
import { checkOpening, checkPayingStraight, checkReceiving } from "./checks";
import { invoiceIn, unwrapCode } from "./codes";
import { ContractReader } from "./contract";
import { TESTNET, type Deployment } from "./deployment";
import { SkyjarError } from "./errors";
import { toStroops } from "./money";
import { signCall, type Signer } from "./signer";

const POLL_MS = 500;
/** How many looks in a row may fail before we give up: two minutes' worth. Counted,
 *  not timed, so that a computer waking from its sleep goes on where it was. */
const PATIENCE = 240;

export interface SkyjarOptions {
  /** Where the API runs, such as https://api.example.com. Empty for the same website. */
  apiUrl: string;
  /** Whose key signs. Without one, you can look but not pay. */
  signer?: Signer;
  /** The contract to trust. The API cannot talk you into using another one. */
  deployment?: Deployment;
  /** A session from an earlier `signIn`. */
  token?: string;
}

/**
 * A Skyjar wallet. The API does the work, and this checks it: what it signs,
 * and the invoices it gets, have to fit the contract it was made for.
 */
export class Skyjar {
  readonly deployment: Deployment;
  /** The contract itself, read from Stellar without going through the API. */
  readonly contract: ContractReader;
  token: string | undefined;
  private readonly apiUrl: string;
  private readonly signer: Signer | undefined;
  /** Invoices we already have a lock for. One lock can only pay for one of them. */
  private readonly locked = new Set<string>();

  constructor({ apiUrl, signer, deployment = TESTNET, token }: SkyjarOptions) {
    this.apiUrl = apiUrl.replace(/\/$/, "");
    this.signer = signer;
    this.deployment = deployment;
    this.contract = new ContractReader(deployment);
    this.token = token;
  }

  get address(): string {
    return this.key().address;
  }

  status(): Promise<Status> {
    return this.get("/v1/status");
  }

  // --- Your wallet ---------------------------------------------------------------

  /** Get the account ready to hold USDC. Costs nothing. False if it was ready already. */
  async openWallet(): Promise<boolean> {
    const { transaction } = await this.post<{ transaction: string | null }>("/v1/wallets", { address: this.address });
    if (!transaction) return false;
    checkOpening(transaction, this.address, this.deployment);
    await this.post("/v1/wallets/signed", { transaction: await this.key().signTransaction(transaction) });
    return true;
  }

  /** Prove that the account is yours. Needed for your history, your links and your name, never to pay. */
  async signIn(): Promise<Account> {
    const { message } = await this.post<{ message: string }>("/v1/session/challenge", { address: this.address });
    const signature = toBase64(await this.key().signMessage(message));
    const session = await this.post<{ token: string; account: Account }>("/v1/session", { message, signature });
    this.token = session.token;
    return session.account;
  }

  account(): Promise<Account> {
    return this.get("/v1/me");
  }

  /** Choose the name in your Lightning address. The old one keeps working. */
  setName(name: string): Promise<Account> {
    return this.request("PUT", "/v1/me/name", { name });
  }

  /** Everything you sent and received, newest first. */
  activity(): Promise<Activity[]> {
    return this.get("/v1/me/activity");
  }

  /** USDC in the account, in stroops, straight from Stellar. */
  balance(): Promise<bigint> {
    return this.contract.balance(this.address);
  }

  // --- Sending -------------------------------------------------------------------

  /** Who something is, before paying them. */
  recipient(to: string): Promise<Recipient> {
    return this.get(`/v1/recipient?to=${encodeURIComponent(to)}`);
  }

  /** Work out what a payment costs. Nothing moves until it is confirmed. */
  async prepare(request: Omit<PaymentRequest, "payer">): Promise<NewPayment> {
    const prepared = await this.post<NewPayment>("/v1/payments", { ...request, payer: this.address });
    await this.checkRecipient(request.to, prepared.payment);
    return prepared;
  }

  /** The payment has to go to the invoice or the account that was given. Names and phone numbers are the API's word. */
  private async checkRecipient(to: string, { invoice, receiver, hash }: Payment): Promise<void> {
    const account = unwrapCode(to);
    if (StrKey.isValidEd25519PublicKey(account) || StrKey.isValidContract(account)) {
      if (receiver !== account) throw new Error("Refused to pay: this is not the account you gave.");
    }
    const given = invoiceIn(to);
    if (!given || (invoice === given && !receiver)) return;
    // Someone on Skyjar can have their invoice paid straight in USDC. Any other change of plan is refused.
    if (!receiver || !hash) throw new Error("Refused to pay: this is not the invoice you gave.");
    await checkPayingStraight(this.contract, { ...(await this.incoming(hash)), invoice: given }, receiver);
  }

  /** Sign a prepared payment, exactly as it was shown, and send it on its way. */
  async confirm({ payment, sign }: NewPayment): Promise<Payment> {
    if (payment.payer !== this.address) throw new Error("Refused to sign: this payment is for another account.");
    const entry = await signCall(sign, payerCall(this.deployment, payment), this.key(), this.deployment.networkPassphrase);
    return this.post(`/v1/payments/${payment.id}/signature`, { entry });
  }

  /** Prepare, confirm and wait. `most` is the most USDC this may cost, fee included. */
  async pay(request: Omit<PaymentRequest, "payer">, { most }: { most: string }): Promise<Payment> {
    const prepared = await this.prepare(request);
    const { amount } = prepared.payment;
    if (toStroops(amount) > toStroops(most)) throw new Error(`Refused to pay: this costs ${amount} USDC, more than ${most}.`);
    return this.follow(await this.confirm(prepared));
  }

  payment(id: string): Promise<Payment> {
    return this.get(`/v1/payments/${id}`);
  }

  // --- Receiving -----------------------------------------------------------------

  /**
   * Ask for money over Lightning. With `locked`, the contract holds the USDC
   * before anyone pays. Without it, the contract takes the USDC from the
   * provider's deposit if it never comes.
   */
  async receive(request: Omit<InvoiceRequest, "receiver">): Promise<Incoming> {
    const asked = await this.post<Incoming>("/v1/invoices", { ...request, receiver: this.address });
    if (request.locked && !asked.lock) throw new Error("Refused: the USDC for this invoice is not locked.");
    const hash = await checkReceiving(this.contract, asked, this.address, request.usdc);
    if (asked.lock) {
      if (this.locked.has(hash)) throw new Error("Refused: this USDC is already locked for another invoice of yours.");
      this.locked.add(hash);
    }
    return asked;
  }

  incoming(hash: string): Promise<Incoming> {
    return this.get(`/v1/invoices/${hash}`);
  }

  links(): Promise<OwnPayLink[]> {
    return this.get("/v1/me/links");
  }

  /** Make a page where anyone can pay you. Leave out `usdc` to let them choose. */
  createLink(link: { title: string; usdc?: string; once?: boolean }): Promise<OwnPayLink> {
    return this.post("/v1/me/links", link);
  }

  closeLink(id: string): Promise<OwnPayLink> {
    return this.request("DELETE", `/v1/me/links/${id}`);
  }

  link(id: string): Promise<PayLink> {
    return this.get(`/v1/links/${id}`);
  }

  /** An invoice for someone's link, for a wallet that is not on Skyjar. */
  linkInvoice(id: string, usdc?: string): Promise<Incoming> {
    return this.post(`/v1/links/${id}/invoices`, { usdc });
  }

  // --- Both ----------------------------------------------------------------------

  /**
   * Wait until nothing more will happen, or until `until` says so, calling
   * `onChange` on the way. The payment goes on without us, so a lost
   * connection is no reason to stop.
   */
  async follow<T extends Payment | Incoming>(
    record: T,
    onChange?: (latest: T) => void,
    until: (latest: T) => boolean = isFinal,
  ): Promise<T> {
    let latest = record;
    let misses = 0;
    while (!until(latest)) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      const next = await this.latest(latest).catch((error: unknown) => {
        if (!(error instanceof SkyjarError && error.mayPass) || ++misses > PATIENCE) throw error;
        return null;
      });
      if (!next) continue;
      misses = 0;
      if (next.state !== latest.state) onChange?.(next);
      latest = next;
    }
    return latest;
  }

  private latest<T extends Payment | Incoming>(record: T): Promise<T> {
    const answer = record.type === "payment" ? this.payment(record.id) : this.incoming(record.hash);
    return answer as Promise<T>;
  }

  cashOut(): Promise<CashOut> {
    return this.get("/v1/cash-out");
  }

  /** Test networks only. */
  readonly sandbox = {
    usdc: () => this.post<{ hash: string }>("/v1/sandbox/usdc", { address: this.address }),
    /** An invoice from the test wallet, to try paying. */
    invoice: (sats: number, note?: string) =>
      this.post<{ invoice: string }>("/v1/sandbox/invoices", { sats, note }).then(({ invoice }) => invoice),
    /** Have the test wallet pay a Skyjar invoice, and wait for the receipt that any payer gets. */
    pay: async ({ invoice, hash }: Pick<Incoming, "invoice" | "hash">) => {
      let sent = await this.post<TestPayment>("/v1/sandbox/payments", { invoice });
      while (sent.status === "pending") {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        sent = await this.get<TestPayment>(`/v1/sandbox/payments/${hash}`);
      }
      return sent;
    },
  };

  private key(): Signer {
    if (!this.signer) throw new Error("This needs a signer. Pass one when you create Skyjar.");
    return this.signer;
  }

  private get<T>(path: string): Promise<T> {
    return this.request("GET", path);
  }

  private post<T>(path: string, body: object): Promise<T> {
    return this.request("POST", path, body);
  }

  private async request<T>(method: string, path: string, body?: object): Promise<T> {
    const reply = await fetch(this.apiUrl + path, {
      method,
      headers: {
        // Browsers send a request again when a connection goes silent. The key shows that it is the same one.
        ...(body && { "content-type": "application/json", "idempotency-key": newKey() }),
        ...(this.token && { authorization: `Bearer ${this.token}` }),
      },
      body: body && JSON.stringify(body),
    }).catch(() => {
      throw new SkyjarError(0, "unreachable", "Could not reach Skyjar. Check your connection and try again.");
    });
    const json = (await reply.json().catch(() => ({}))) as { error?: { code: string; message: string } };
    if (reply.ok) return json as T;
    throw new SkyjarError(
      reply.status,
      json.error?.code ?? "unreachable",
      json.error?.message ?? "Skyjar did not answer. Try again in a moment.",
    );
  }
}

function newKey(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

export interface TestPayment {
  status: "pending" | "succeeded" | "failed";
  preimage: string | null;
  reason: string | null;
}

const FINAL = new Set(["settled", "refunded", "failed", "returned", "expired", "made_good"]);

/** True once nothing more will happen. */
export function isFinal({ state }: Pick<Payment | Incoming, "state">): boolean {
  return FINAL.has(state);
}

/** What someone signs to make a payment, and the one transfer it lets the contract make. */
export function payerCall(deployment: Deployment, payment: Payment): { call: Call; allowed: Call[] } {
  const { payer, provider, receiver, invoice, airtime, deadline } = payment;
  const amount = toStroops(payment.amount);
  const bond = toStroops(payment.bond);
  const intoContract = calls.transfer(deployment, payer, deployment.contract, amount);
  if (receiver) return { call: calls.transfer(deployment, payer, receiver, amount), allowed: [] };
  if (provider && invoice) {
    return { call: calls.pay(deployment, { payer, provider, amount, bond, invoice, deadline }), allowed: [intoContract] };
  }
  if (provider && airtime) {
    const order = { id: BigInt(airtime.order), payer, seller: provider, amount, bond, deadline };
    return { call: calls.order(deployment, order), allowed: [intoContract] };
  }
  throw new Error("Refused to sign: this payment does not say what it is for.");
}
