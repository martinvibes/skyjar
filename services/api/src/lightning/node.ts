/** Talks to one Lightning node through `services/lightning`. */

export interface HeldPayment {
  payment_hash: string;
  msat: number;
  /** Block height at which it goes back to the sender by itself. */
  claim_deadline: number | null;
}

export interface SentPayment {
  status: "pending" | "succeeded" | "failed";
  preimage: string | null;
  reason: string | null;
}

export interface NodeStatus {
  node_id: string;
  network: string;
  height: number;
  onchain_sats: number;
  channels: { peer: string; capacity_sats: number; can_send_msat: number; can_receive_msat: number; usable: boolean }[];
}

export interface NewInvoice {
  msat: number;
  expirySeconds: number;
  /** Hold the payment for this hash. Without it, the node takes it right away. */
  hash?: string;
  description?: string;
  descriptionHash?: string;
}

export class LightningNode {
  constructor(private readonly at: { url: string; token?: string }) {}

  status = () => this.call<NodeStatus>("GET", "/status");

  invoice = (invoice: NewInvoice) =>
    this.call<{ invoice: string; payment_hash: string }>("POST", "/invoices", {
      msat: invoice.msat,
      expiry_secs: invoice.expirySeconds,
      payment_hash: invoice.hash,
      description: invoice.description,
      description_hash: invoice.descriptionHash,
    });

  /** Start paying. Asking again for the same invoice never pays it twice. */
  pay = (invoice: string, limits: { maxBlocks?: number; maxFeeMsat?: number } = {}) =>
    this.call<SentPayment>("POST", "/pay", {
      invoice,
      max_blocks: limits.maxBlocks,
      max_fee_msat: limits.maxFeeMsat,
    });

  /** How a payment is going, or null if this node never saw it. */
  payment = (hash: string) => this.callOrNull<SentPayment>("GET", `/payments/${hash}`);

  held = () => this.call<{ height: number; payments: HeldPayment[] }>("GET", "/held");

  /** Take a held payment. False if there is nothing held for this secret. */
  claim = async (preimage: string) => (await this.callOrNull("POST", "/claim", { preimage })) !== null;

  /** Return a held payment. False if there is nothing held for this hash. */
  giveBack = async (hash: string) => (await this.callOrNull("POST", "/fail", { payment_hash: hash })) !== null;

  newAddress = async () => (await this.call<{ address: string }>("POST", "/address")).address;

  openChannel = (peer: { nodeId: string; address: string }, sats: number, pushMsat: number) =>
    this.call("POST", "/channels", { node_id: peer.nodeId, address: peer.address, sats, push_msat: pushMsat });

  private async call<T>(method: string, path: string, body?: object): Promise<T> {
    const reply = await this.request(method, path, body);
    const json = (await reply.json().catch(() => ({}))) as { error?: string };
    if (!reply.ok) throw new Error(`Lightning node: ${json.error ?? reply.status}`);
    return json as T;
  }

  private async callOrNull<T>(method: string, path: string, body?: object): Promise<T | null> {
    const reply = await this.request(method, path, body);
    if (reply.status === 404) return null;
    const json = (await reply.json().catch(() => ({}))) as { error?: string };
    if (!reply.ok) throw new Error(`Lightning node: ${json.error ?? reply.status}`);
    return json as T;
  }

  private request(method: string, path: string, body?: object): Promise<Response> {
    return fetch(this.at.url + path, {
      method,
      headers: {
        ...(body && { "content-type": "application/json" }),
        ...(this.at.token && { authorization: `Bearer ${this.at.token}` }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    }).catch((cause: Error) => {
      throw new Error("Lightning node: no answer", { cause });
    });
  }
}
