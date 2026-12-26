/**
 * Airtime is simulated: the money and the contract are real, the phone is not
 * topped up. A real reseller goes behind `topUp`, and nothing else changes.
 */

/** Which operator a Nigerian number was given out by. */
const OPERATORS: Record<string, string[]> = {
  MTN: ["0703", "0706", "0803", "0806", "0810", "0813", "0814", "0816", "0903", "0906", "0913", "0916"],
  Airtel: ["0701", "0708", "0802", "0808", "0812", "0901", "0902", "0904", "0907", "0912"],
  Glo: ["0705", "0805", "0807", "0811", "0815", "0905", "0915"],
  "9mobile": ["0809", "0817", "0818", "0908", "0909"],
};

export const LEAST_NGN = 50;
export const MOST_NGN = 50_000;

export interface Phone {
  /** With the country code: +2348031234567. */
  number: string;
  operator: string;
}

/** Read a Nigerian mobile number, with or without its country code. */
export function readPhone(text: string): Phone | null {
  const digits = text.replace(/[\s()-]/g, "").replace(/^(\+234|234)(?=\d{10}$)/, "0");
  const operator = Object.keys(OPERATORS).find((name) => OPERATORS[name]!.includes(digits.slice(0, 4)));
  return /^0\d{10}$/.test(digits) && operator ? { number: `+234${digits.slice(1)}`, operator } : null;
}

/** Top up a phone. Numbers ending in 0000 fail, to show what happens then. */
export async function topUp(number: string): Promise<{ sent: true } | { sent: false; reason: string }> {
  return number.endsWith("0000")
    ? { sent: false, reason: "The operator did not accept this number, so the money went back." }
    : { sent: true };
}
