/** Something Skyjar refused, with a message that can be shown to a person. */
export class SkyjarError extends Error {
  constructor(
    /** HTTP status, or 0 without a connection. From 400 to 499, the request itself was refused. */
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SkyjarError";
  }

  /** Trouble with the connection or the server, not with what was asked. The same request may work later. */
  get mayPass(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

/** A transaction that Stellar or a contract refused. Nothing was moved. */
export class StellarError extends Error {
  constructor(
    message: string,
    /** The contract's error number, when a contract refused. */
    readonly code?: number,
  ) {
    super(message);
    this.name = "StellarError";
  }

  /** Read a failure from Soroban RPC, such as "HostError: Error(Contract, #30)". */
  static from(detail: string): StellarError {
    const code = /Error\(Contract, #(\d+)\)/.exec(detail)?.[1];
    if (code === undefined) return new StellarError(`Stellar refused this: ${detail.split("\n")[0]}`);
    return new StellarError(CONTRACT_ERRORS[Number(code)] ?? `The contract refused this (error ${code}).`, Number(code));
  }
}

/** Numbers from `contracts/skyjar/src/error.rs`, then the two a USDC transfer can give. */
export const ContractError = {
  AlreadySettled: 3,
  DeadlinePassed: 5,
  DuplicatePayment: 30,
  DuplicateLock: 31,
  DuplicateOrder: 32,
  AlreadyDelivered: 33,
  ProviderExists: 40,
  NotEnoughUsdc: 10,
  NoTrustline: 13,
} as const;

const CONTRACT_ERRORS: Record<number, string> = {
  1: "The amount has to be more than zero.",
  2: "The contract has no record of this.",
  3: "This is already finished.",
  4: "The deadline is too close.",
  5: "The deadline has passed.",
  6: "It is too early for this.",
  7: "There is nothing to collect.",
  8: "The deadline is too far away.",
  10: "There is not enough USDC in this account.",
  13: "This account cannot hold USDC yet.",
  20: "This is not a Lightning invoice.",
  21: "This invoice has a typing mistake in it.",
  22: "This invoice's signature is not valid.",
  23: "This invoice does not say how much to pay.",
  24: "This invoice has expired.",
  30: "This invoice is already being paid, or was paid before.",
  31: "There is already a lock for this secret.",
  32: "There is already an order with this number.",
  33: "The receiver already has everything they are owed.",
  34: "This secret does not belong to this invoice.",
  35: "These terms are not written the way the contract expects.",
  36: "These terms are not the ones the provider signed.",
  40: "This provider has already joined.",
  41: "This provider has not joined.",
  42: "Another provider already uses this Lightning node.",
  43: "This invoice does not prove that you run the node.",
  44: "The provider's deposit is empty.",
};
