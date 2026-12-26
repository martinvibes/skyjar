/**
 * One box, any input: figure out what the user pasted and how to pay it.
 */

export type Resolved =
  | { kind: "invoice"; invoice: string }
  | { kind: "lightning_address"; address: string; domain: string; user: string }
  | { kind: "cashtag"; address: string }
  | { kind: "lnurl"; url: string }
  | { kind: "stellar_address"; address: string }
  | { kind: "stellar_name"; name: string }
  | { kind: "phone"; phone: string; e164: string }
  | { kind: "bitcoin_address"; address: string }
  | { kind: "unknown" };

const STELLAR_G = /^G[A-Z2-7]{55}$/;
const STELLAR_C = /^C[A-Z2-7]{55}$/;
const STELLAR_M = /^M[A-Z2-7]{68}$/;

export function resolveInput(raw: string): Resolved {
  const text = raw.trim();
  if (!text) return { kind: "unknown" };

  if (/^ln(bc|tb|bcrt|sb)[0-9a-z]+$/i.test(text)) {
    return { kind: "invoice", invoice: text.toLowerCase() };
  }
  if (/^lnurl1[0-9a-z]+$/i.test(text)) {
    return { kind: "lnurl", url: text };
  }
  if (text.startsWith("$") && /^[a-zA-Z][a-zA-Z0-9_]{0,20}$/.test(text.slice(1))) {
    return { kind: "cashtag", address: `${text.slice(1)}@cash.app` };
  }
  if (STELLAR_G.test(text) || STELLAR_C.test(text) || STELLAR_M.test(text)) {
    return { kind: "stellar_address", address: text };
  }
  if (/^[a-z0-9][a-z0-9-]*\*[a-z0-9.-]+\.[a-z]{2,}$/i.test(text)) {
    return { kind: "stellar_name", name: text.toLowerCase() };
  }
  if (/^(bc1|tb1|bcrt1)[02-9ac-hj-np-z]{20,}$/i.test(text) || /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(text)) {
    return { kind: "bitcoin_address", address: text };
  }

  // Phone numbers: Nigerian mobile (0XXXXXXXXXX or +234XXXXXXXXXX) or other E.164.
  const digits = text.replace(/[\s()-]/g, "");
  if (/^0[789][01]\d{8}$/.test(digits)) {
    return { kind: "phone", phone: digits, e164: `+234${digits.slice(1)}` };
  }
  if (/^\+[1-9]\d{7,14}$/.test(digits)) {
    return { kind: "phone", phone: digits, e164: digits };
  }

  // Lightning address: user@domain
  const m = /^([a-zA-Z0-9._-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/.exec(text);
  if (m) {
    return { kind: "lightning_address", address: text.toLowerCase(), user: m[1].toLowerCase(), domain: m[2].toLowerCase() };
  }

  return { kind: "unknown" };
}

/** Describe how a resolved input can be paid (for the UI). */
export function routeOf(r: Resolved): string {
  switch (r.kind) {
    case "invoice":
      return "lightning";
    case "lightning_address":
    case "cashtag":
    case "lnurl":
      return "lightning";
    case "stellar_address":
    case "stellar_name":
      return "stellar";
    case "phone":
      return "topup";
    case "bitcoin_address":
      return "unsupported";
    default:
      return "unknown";
  }
}
