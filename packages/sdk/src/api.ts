/**
 * What the API sends. USDC amounts are text like "12.5", because they can be
 * too exact for a JavaScript number. Times are Unix milliseconds, except
 * `deadline` and `expiresAt`, which are Unix seconds.
 */
import type { AuthRequest } from "./signer";

/** Someone with a Skyjar wallet. */
export interface Account {
  address: string;
  name: string;
  /** Any Lightning wallet can pay this, and `address` gets USDC. */
  lightningAddress: string;
}

// --- Money going out ----------------------------------------------------------

export type PaymentKind =
  /** Locked in the contract until a Lightning invoice is paid. */
  | "lightning"
  /** Straight to a Stellar account. */
  | "usdc"
  /** Locked in the contract until a phone is topped up. */
  | "airtime";

export type PaymentState =
  /** Waiting for the payer's signature. */
  | "signing"
  /** The signed transaction is on its way to Stellar. */
  | "submitted"
  /** The contract holds the payer's USDC and the provider's bond. */
  | "locked"
  /** The Lightning payment, or the top-up, is on its way. */
  | "paying"
  /** Paid. The receipt is being shown to the contract. */
  | "paid"
  | "settled"
  /** It could not be paid, so the USDC is going back. */
  | "cancelling"
  /** The deadline passed, so the USDC and the bond are going to the payer. */
  | "refunding"
  | "refunded"
  /** Stellar refused it. Nothing was moved. */
  | "failed";

export interface Payment {
  type: "payment";
  id: string;
  kind: PaymentKind;
  state: PaymentState;
  payer: string;
  /** Who carries it out and puts up the bond. Null when the USDC goes straight to someone. */
  provider: string | null;
  /** Who gets it, the way the payer would say it. */
  recipient: string;
  /** Their Stellar address, when the USDC goes straight to them. */
  receiver: string | null;
  /** Everything the payer gives, fee included. */
  amount: string;
  fee: string;
  /** The provider's own USDC. The payer gets it too if the deadline passes. */
  bond: string;
  deadline: number;
  invoice: string | null;
  msat: number | null;
  /** The hash of the invoice it pays. A Lightning payment goes by this name in the contract. */
  hash: string | null;
  /** The receipt. Only whoever got paid could have given it out. */
  preimage: string | null;
  airtime: { order: string; phone: string; operator: string; ngn: number } | null;
  lockTx: string | null;
  endTx: string | null;
  /** Why it did not go as planned. */
  problem: string | null;
  /** The provider was told to misbehave. */
  drill: boolean;
  createdAt: number;
  updatedAt: number;
}

/** A payment that is ready to be signed. Check `sign` with `signCall` before signing. */
export interface NewPayment {
  payment: Payment;
  sign: AuthRequest;
}

export interface PaymentRequest {
  payer: string;
  /** An invoice, a Lightning address, a $cashtag, a Skyjar name or link, a Stellar address, or a phone number. */
  to: string;
  /** How much the recipient gets, unless their invoice already says it. Give one of these. */
  usdc?: string;
  sats?: number;
  ngn?: number;
  note?: string;
  /** Test networks only: the provider locks its bond and then does nothing. */
  drill?: boolean;
}

/** What Skyjar makes of something typed into the "to" box. */
export interface Recipient {
  kind: PaymentKind;
  /** Who it is, ready to show. */
  label: string;
  /** Set when the amount is not up to the payer. */
  usdc: string | null;
  msat: number | null;
  /** The mobile operator, for a phone number. */
  operator: string | null;
}

// --- Money coming in ----------------------------------------------------------

export type IncomingState =
  | "waiting"
  /** The Lightning money has arrived and is on hold. */
  | "held"
  /** The receiver has their USDC. Only now is the Lightning money taken. */
  | "delivered"
  | "settled"
  /** It could not be delivered, so the Lightning money is going back. */
  | "returning"
  | "returned"
  | "expired"
  /** Drill: the provider took the Lightning money and paid nobody. */
  | "kept"
  /** Drill: the contract paid the receiver from the provider's deposit. */
  | "made_good";

export interface Incoming {
  type: "incoming";
  /** The Lightning payment hash. */
  hash: string;
  state: IncomingState;
  receiver: string;
  /** What it is for. */
  note: string;
  linkId: string | null;
  /** What the receiver gets. */
  amount: string;
  msat: number;
  invoice: string;
  /** What the provider signed. In an instant invoice, `claimUnpaid` holds it to this. */
  terms: string;
  /**
   * Set when the contract already holds the USDC for the receiver. The payer's
   * receipt releases it, so nobody has to be trusted to send it.
   */
  lock: {
    /** Unix seconds. After this the USDC goes back to the provider. */
    until: number;
    tx: string;
  } | null;
  expiresAt: number;
  /** The receipt, once the receiver has been paid over Lightning. */
  preimage: string | null;
  endTx: string | null;
  problem: string | null;
  drill: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface InvoiceRequest {
  receiver: string;
  /** How much the receiver gets, or how much the payer sends. Give one of these. */
  usdc?: string;
  sats?: number;
  note?: string;
  /** Have the USDC locked in the contract before anyone is asked to pay. Takes a few seconds longer. */
  locked?: boolean;
  /** Test networks only: the provider keeps the money. */
  drill?: boolean;
}

/** USDC that came straight to someone's account on Stellar, from outside Skyjar. */
export interface Deposit {
  type: "deposit";
  id: string;
  /** Stellar has finished with it by the time we see it. */
  state: "settled";
  receiver: string;
  /** The Stellar address it came from. */
  from: string;
  amount: string;
  /** Test networks only: it is what `sandbox.usdc` gave them. */
  gift: boolean;
  tx: string;
  createdAt: number;
}

/** One thing that happened to someone's money. */
export type Activity = Payment | Incoming | Deposit;

/** A page anyone can pay on. */
export interface PayLink {
  id: string;
  url: string;
  title: string;
  /** Null when the payer chooses. */
  usdc: string | null;
  once: boolean;
  /** False once it is closed, or paid when it can only be paid once. */
  open: boolean;
  owner: { address: string; name: string };
  createdAt: number;
}

/** A link as its owner sees it. */
export interface OwnPayLink extends PayLink {
  payments: number;
  total: string;
}

// --- About the service --------------------------------------------------------

export interface Status {
  network: string;
  contract: string;
  token: string;
  /** Null while the provider cannot take or make payments. */
  provider: {
    address: string;
    nodeId: string;
    deposit: string;
    balance: string;
    /** Unix seconds after which the deposit can leave. 0 when it is staying. */
    leaveAfter: number;
    canPaySats: number;
    canTakeSats: number;
  } | null;
  lightningNetwork: string | null;
  msatPerUsdc: number | null;
  feeBps: number;
  bond: string;
  maxPayment: string;
  deadlineSeconds: number;
  /** Test networks only. */
  sandbox: { usdc: boolean; wallet: boolean };
}

export interface CashOut {
  /** Nothing is paid out yet, and nothing here pretends otherwise. */
  status: "in the works";
  partner: string;
  corridors: {
    currency: string;
    country: string;
    methods: string[];
    /** Some of the banks and mobile money services there. */
    places: string[];
    /** How many there are in all. */
    reach: number;
  }[];
}
