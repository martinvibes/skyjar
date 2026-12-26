export interface SkyjarConfig {
  contractId: string;
  tokenId: string;
  usdcIssuer: string;
  networkPassphrase: string;
  rpcUrl: string;
  domain: string;
  publicUrl: string;
  provider: { name: string; address: string | null; feeBps: number; bondUsdc: string; deadlineSeconds: number };
  quoteTtlSeconds: number;
  topup: { mode: string };
  cashout: { mode: string; partner: string };
}

export interface Quote {
  id: string;
  invoice: string;
  paymentHash: string;
  msat: number;
  usdcBase: string;
  fee: string;
  total: string;
  bond: string;
  rate: number;
  rateSource: string;
  provider: string;
  expiresAt: number;
}

export interface ResolveResult {
  route: "lightning" | "stellar" | "topup" | "unsupported" | "unknown";
  resolved: { kind: string; [k: string]: unknown };
  quote: Quote | null;
}

export type PaymentState = "awaiting_signature" | "locked" | "paying" | "paid" | "refunded" | "failed";

export interface Payment {
  id: string;
  paymentHash: string;
  payer: string;
  provider: string;
  amount: string;
  bond: string;
  deadline: number;
  state: PaymentState;
  txHash?: string;
  claimTxHash?: string;
  refundTxHash?: string;
  error?: string;
}

export type RequestState = "awaiting_invoice" | "awaiting_payment" | "locked" | "claimed" | "expired";

export interface PaymentLink {
  id: string;
  url: string;
  receiver: string;
  amount: string;
  memo: string;
  state: RequestState;
  paymentHash?: string;
  invoice?: string;
  lockDeadline?: number;
  lockTxHash?: string;
  claimTxHash?: string;
  paidVia?: "lightning" | "escrow";
  createdAt: number;
}

/** A payment link whose secret the receiver keeps (not the server). */
export interface ClaimableLink extends PaymentLink {
  secret: string;
  claim(): Promise<PaymentLink>;
}

export interface Topup {
  id: string;
  phone: string;
  network: string;
  ngn: number;
  usdc: string;
  simulated: boolean;
  status: "SUCCESSFUL" | "FAILED";
  reference: string;
}

export interface CashoutOptions {
  status: "planned" | "live";
  partner: string;
  partnerUrl: string;
  docs: string;
  corridors: { currency: string; country: string; methods: string[] }[];
  note: string;
}

export interface CashoutRequest {
  amountUsdc: string;
  currency: string;
  beneficiary: { name: string; account: string; institution: string };
}
