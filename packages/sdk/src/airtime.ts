/** The first four digits of a Nigerian mobile number say which operator gave it out. */
const OPERATORS = {
  MTN: ["0703", "0704", "0706", "0707", "0803", "0806", "0810", "0813", "0814", "0816", "0903", "0906", "0913", "0916"],
  Airtel: ["0701", "0708", "0802", "0808", "0812", "0901", "0902", "0904", "0907", "0911", "0912"],
  Glo: ["0705", "0805", "0807", "0811", "0815", "0905", "0915"],
  /** Called 9mobile until 2025. */
  T2: ["0809", "0817", "0818", "0908", "0909"],
} as const satisfies Record<string, readonly string[]>;

export type Operator = keyof typeof OPERATORS;

/** A number the way it is dialled in Nigeria: 08031234567. It may still be on its way, so any beginning of one works. */
export function dialled(typed: string): string {
  return typed.replace(/[\s().-]/g, "").replace(/^\+?2340?/, "0");
}

/** The operator behind a number, or behind the first digits of one. Null while nobody can say. */
export function operatorOf(typed: string): Operator | null {
  const start = dialled(typed).slice(0, 4);
  const found = Object.entries(OPERATORS).find(([, starts]) => (starts as readonly string[]).includes(start));
  return (found?.[0] as Operator | undefined) ?? null;
}
