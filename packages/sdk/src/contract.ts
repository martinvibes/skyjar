import { scValToNative, type rpc, type xdr } from "@stellar/stellar-sdk";
import { toHex } from "./bytes";
import { arg, type Call } from "./calls";
import type { Deployment } from "./deployment";
import { stellarServer } from "./stellar";
import { tryCall } from "./submit";

const ESCROW_STATES = ["open", "settled", "cancelled", "refunded"] as const;
const LOCK_STATES = ["open", "claimed", "returned"] as const;

export interface ProviderRecord {
  /** The Lightning node this provider proved it runs. */
  nodeId: string;
  deposit: bigint;
  /** Unix seconds after which the deposit can leave. 0 when it is staying. */
  leaveAfter: number;
}

export interface PaymentRecord {
  payer: string;
  provider: string;
  amount: bigint;
  bond: bigint;
  msat: bigint;
  deadline: number;
  state: (typeof ESCROW_STATES)[number];
}

export interface LockRecord {
  receiver: string;
  amount: bigint;
  deadline: number;
  state: (typeof LOCK_STATES)[number];
}

export interface DeliveryRecord {
  receiver: string;
  amount: bigint;
}

export interface OrderRecord {
  payer: string;
  seller: string;
  amount: bigint;
  bond: bigint;
  deadline: number;
  state: (typeof ESCROW_STATES)[number];
}

export interface InvoiceRecord {
  /** What the node signed. Two invoices can share a payment hash, but never this. */
  id: string;
  paymentHash: string;
  /** 0 when the invoice leaves the amount open. */
  msat: bigint;
  /** The Lightning node that signed the invoice. */
  nodeId: string;
  /** Unix seconds. */
  expiresAt: number;
  descriptionHash: string | null;
}

/**
 * Reads the Skyjar contract straight from Stellar. Nothing here asks our API,
 * so it can be used to check what our API says.
 */
export class ContractReader {
  readonly server: rpc.Server;

  constructor(readonly deployment: Deployment) {
    this.server = stellarServer(deployment.rpcUrl);
  }

  async provider(address: string): Promise<ProviderRecord | null> {
    const found = await this.view<Raw | null>("get_provider", arg.address(address));
    return found && { nodeId: hex(found.node_pubkey), deposit: big(found.deposit), leaveAfter: Number(found.leave_after) };
  }

  /** Which provider runs a Lightning node. An invoice names its node, so this says who answers for it. */
  providerOf(nodeId: string): Promise<string | null> {
    return this.view<string | null>("provider_of", arg.hash(nodeId));
  }

  payment(provider: string, paymentHash: string): Promise<PaymentRecord | null> {
    return this.escrow("get_payment", [arg.address(provider), arg.hash(paymentHash)], (raw) => ({
      payer: text(raw.payer),
      provider: text(raw.provider),
      msat: big(raw.msat),
    }));
  }

  order(seller: string, id: bigint): Promise<OrderRecord | null> {
    return this.escrow("get_order", [arg.address(seller), arg.number(id)], (raw) => ({
      payer: text(raw.payer),
      seller: text(raw.seller),
    }));
  }

  /** The secret behind a payment hash, once anyone has shown it to the contract. */
  async receipt(paymentHash: string): Promise<string | null> {
    const found = await this.view<Uint8Array | null>("get_receipt", arg.hash(paymentHash));
    return found && toHex(found);
  }

  async lock(funder: string, hash: string): Promise<LockRecord | null> {
    const found = await this.view<Raw | null>("get_lock", arg.address(funder), arg.hash(hash));
    return (
      found && {
        receiver: text(found.receiver),
        amount: big(found.amount),
        deadline: Number(found.deadline),
        state: LOCK_STATES[Number(found.state)]!,
      }
    );
  }

  /** What was paid out for one invoice, by the node that signed it. */
  async delivery({ nodeId, id }: Pick<InvoiceRecord, "nodeId" | "id">): Promise<DeliveryRecord | null> {
    const found = await this.view<Raw | null>("get_delivery", arg.hash(nodeId), arg.hash(id));
    return found && { receiver: text(found.receiver), amount: big(found.amount) };
  }

  /** Have the contract check an invoice's signature and say what it contains. */
  async invoice(invoice: string): Promise<InvoiceRecord> {
    const info = await this.view<Raw>("parse_invoice", arg.text(invoice));
    return {
      id: hex(info.id),
      paymentHash: hex(info.payment_hash),
      msat: big(info.msat),
      nodeId: hex(info.node_pubkey),
      expiresAt: Number(info.timestamp) + Number(info.expiry),
      descriptionHash: info.description_hash ? hex(info.description_hash) : null,
    };
  }

  pending(owner: string): Promise<bigint> {
    return this.view<bigint>("pending", arg.address(owner));
  }

  noticePeriod(): Promise<bigint> {
    return this.view<bigint>("notice_period");
  }

  /** USDC held by any account or contract. 0 for an account that does not exist yet. */
  async balance(address: string): Promise<bigint> {
    try {
      return await this.read<bigint>({ contract: this.deployment.token, method: "balance", args: [arg.address(address)] });
    } catch (error) {
      if (error instanceof Error && error.name === "StellarError") return 0n;
      throw error;
    }
  }

  private async escrow<Extra>(method: string, key: xdr.ScVal[], extra: (raw: Raw) => Extra) {
    const found = await this.view<Raw | null>(method, ...key);
    return (
      found && {
        ...extra(found),
        amount: big(found.amount),
        bond: big(found.bond),
        deadline: Number(found.deadline),
        state: ESCROW_STATES[Number(found.state)]!,
      }
    );
  }

  private view<T>(method: string, ...args: xdr.ScVal[]): Promise<T> {
    return this.read<T>({ contract: this.deployment.contract, method, args });
  }

  private async read<T>(call: Call): Promise<T> {
    const { result } = await tryCall(this.server, this.deployment.networkPassphrase, call);
    return (result ? scValToNative(result.retval) : null) as T;
  }
}

/** A contract struct as `scValToNative` returns it. */
type Raw = Record<string, unknown>;

const hex = (value: unknown) => toHex(value as Uint8Array);
const big = (value: unknown) => BigInt(value as bigint);
const text = (value: unknown) => String(value);
