import { Address, nativeToScVal, Operation, xdr } from "@stellar/stellar-sdk";
import { fromHex, utf8 } from "./bytes";
import type { Deployment } from "./deployment";

/** One contract call, ready to send or to compare with what someone is asked to sign. */
export interface Call {
  contract: string;
  method: string;
  args: xdr.ScVal[];
}

export const arg = {
  address: (address: string) => new Address(address).toScVal(),
  amount: (stroops: bigint) => nativeToScVal(stroops, { type: "i128" }),
  number: (value: number | bigint) => nativeToScVal(BigInt(value), { type: "u64" }),
  hash: (hex: string) => xdr.ScVal.scvBytes(fromHex(hex)),
  text: (text: string) => xdr.ScVal.scvBytes(utf8(text)),
};

export interface PayTerms {
  payer: string;
  provider: string;
  amount: bigint;
  bond: bigint;
  invoice: string;
  /** Unix seconds. */
  deadline: number;
}

export interface OrderTerms {
  id: bigint;
  payer: string;
  seller: string;
  amount: bigint;
  bond: bigint;
  deadline: number;
}

export interface LockTerms {
  funder: string;
  receiver: string;
  amount: bigint;
  hash: string;
  deadline: number;
}

/** Every call that changes something, by who has to sign it. */
export const calls = {
  // Signed by whoever pays, and by the provider for its bond.

  pay: (at: Deployment, terms: PayTerms) =>
    skyjar(
      at,
      "pay",
      arg.address(terms.payer),
      arg.address(terms.provider),
      arg.amount(terms.amount),
      arg.amount(terms.bond),
      arg.text(terms.invoice),
      arg.number(terms.deadline),
    ),

  order: (at: Deployment, terms: OrderTerms) =>
    skyjar(
      at,
      "order",
      arg.number(terms.id),
      arg.address(terms.payer),
      arg.address(terms.seller),
      arg.amount(terms.amount),
      arg.amount(terms.bond),
      arg.number(terms.deadline),
    ),

  transfer: (at: Deployment, from: string, to: string, amount: bigint): Call => ({
    contract: at.token,
    method: "transfer",
    args: [arg.address(from), arg.address(to), arg.amount(amount)],
  }),

  // Signed by the provider.

  join: (at: Deployment, provider: string, nodeProof: string, deposit: bigint) =>
    skyjar(at, "join", arg.address(provider), arg.text(nodeProof), arg.amount(deposit)),
  topUp: (at: Deployment, provider: string, amount: bigint) =>
    skyjar(at, "top_up", arg.address(provider), arg.amount(amount)),
  /** `invoiceId` is the one `ContractReader.invoice` gives. */
  deliver: (at: Deployment, provider: string, invoiceId: string, receiver: string, amount: bigint) =>
    skyjar(at, "deliver", arg.address(provider), arg.hash(invoiceId), arg.address(receiver), arg.amount(amount)),
  lock: (at: Deployment, terms: LockTerms) =>
    skyjar(
      at,
      "lock",
      arg.address(terms.funder),
      arg.address(terms.receiver),
      arg.amount(terms.amount),
      arg.hash(terms.hash),
      arg.number(terms.deadline),
    ),
  cancelPayment: (at: Deployment, provider: string, hash: string) =>
    skyjar(at, "cancel_payment", arg.address(provider), arg.hash(hash)),
  settleOrder: (at: Deployment, seller: string, id: bigint) =>
    skyjar(at, "settle_order", arg.address(seller), arg.number(id)),
  cancelOrder: (at: Deployment, seller: string, id: bigint) =>
    skyjar(at, "cancel_order", arg.address(seller), arg.number(id)),

  // Sent by anyone. The contract decides by itself, so nobody has to sign.

  claim: (at: Deployment, provider: string, preimage: string) =>
    skyjar(at, "claim", arg.address(provider), arg.hash(preimage)),
  claimUnpaid: (at: Deployment, invoice: string, preimage: string, terms: string) =>
    skyjar(at, "claim_unpaid", arg.text(invoice), arg.hash(preimage), arg.text(terms)),
  claimLock: (at: Deployment, funder: string, preimage: string) =>
    skyjar(at, "claim_lock", arg.address(funder), arg.hash(preimage)),
  returnLock: (at: Deployment, funder: string, hash: string) =>
    skyjar(at, "return_lock", arg.address(funder), arg.hash(hash)),
  refundPayment: (at: Deployment, provider: string, hash: string) =>
    skyjar(at, "refund_payment", arg.address(provider), arg.hash(hash)),
  refundOrder: (at: Deployment, seller: string, id: bigint) =>
    skyjar(at, "refund_order", arg.address(seller), arg.number(id)),
  collect: (at: Deployment, owner: string) => skyjar(at, "collect", arg.address(owner)),
};

function skyjar(at: Deployment, method: string, ...args: xdr.ScVal[]): Call {
  return { contract: at.contract, method, args };
}

export function toOperation(call: Call, auth: xdr.SorobanAuthorizationEntry[] = []): xdr.Operation {
  return Operation.invokeContractFunction({ contract: call.contract, function: call.method, args: call.args, auth });
}

/** A call together with the calls it is allowed to make for the signer. */
export function toInvocation(call: Call, allowed: Call[] = []): xdr.SorobanAuthorizedInvocation {
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({
        contractAddress: new Address(call.contract).toScAddress(),
        functionName: call.method,
        args: call.args,
      }),
    ),
    subInvocations: allowed.map((inner) => toInvocation(inner)),
  });
}
