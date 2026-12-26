/**
 * Money is counted in stroops, the smallest unit of USDC on Stellar, and kept
 * in whole numbers. Text like "12.50" only appears at the edges.
 */
export const STROOPS_PER_USDC = 10_000_000n;

export function toStroops(usdc: string): bigint {
  const match = /^(\d{1,12})(?:\.(\d{1,7}))?$/.exec(usdc.trim());
  if (!match) throw new Error(`"${usdc}" is not a USDC amount`);
  return BigInt(match[1]!) * STROOPS_PER_USDC + BigInt((match[2] ?? "").padEnd(7, "0"));
}

export function fromStroops(stroops: bigint | string): string {
  const value = BigInt(stroops);
  const fraction = (value % STROOPS_PER_USDC).toString().padStart(7, "0").replace(/0+$/, "");
  return `${value / STROOPS_PER_USDC}${fraction && `.${fraction}`}`;
}

/** USDC that `msat` buys at `msatPerUsdc`. Rounds down, exactly as the contract does. */
export function stroopsFor(msat: bigint, msatPerUsdc: bigint): bigint {
  return (msat * STROOPS_PER_USDC) / msatPerUsdc;
}

/** The least Lightning money worth `stroops` at `msatPerUsdc`. */
export function msatFor(stroops: bigint, msatPerUsdc: bigint): bigint {
  return divideUp(stroops * msatPerUsdc, STROOPS_PER_USDC);
}

export function divideUp(a: bigint, b: bigint): bigint {
  return (a + b - 1n) / b;
}
