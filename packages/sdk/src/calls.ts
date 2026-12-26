import { Address, Contract, nativeToScVal, xdr } from "@stellar/stellar-sdk";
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

export interface TransferTerms {
  from: string;
  to: string;
  amount: bigint;
}

/** The calls a Skyjar user signs. The API builds them, the SDK checks them. */
export const userCalls = {
  pay: (at: Deployment, terms: PayTerms): Call => ({
    contract: at.contract,
    method: "pay",
    args: [
      arg.address(terms.payer),
      arg.address(terms.provider),
      arg.amount(terms.amount),
      arg.amount(terms.bond),
      arg.text(terms.invoice),
      arg.number(terms.deadline),
    ],
  }),

  order: (at: Deployment, terms: OrderTerms): Call => ({
    contract: at.contract,
    method: "order",
    args: [
      arg.number(terms.id),
      arg.address(terms.payer),
      arg.address(terms.seller),
      arg.amount(terms.amount),
      arg.amount(terms.bond),
      arg.number(terms.deadline),
    ],
  }),

  transfer: (at: Deployment, terms: TransferTerms): Call => ({
    contract: at.token,
    method: "transfer",
    args: [arg.address(terms.from), arg.address(terms.to), arg.amount(terms.amount)],
  }),
};

export function toOperation(call: Call): xdr.Operation {
  return new Contract(call.contract).call(call.method, ...call.args);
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
