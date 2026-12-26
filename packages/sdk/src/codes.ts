/**
 * What is inside the codes and links that wallets show: `lightning:…`, or
 * `bitcoin:…?lightning=…`, which holds both kinds of address.
 */
export function unwrapCode(typed: string): string {
  const text = typed.trim().replace(/^lightning:/i, "");
  const both = /^bitcoin:.*[?&]lightning=([^&]+)/i.exec(text)?.[1];
  return both ? unwrapCode(both) : text;
}

/** The Lightning invoice that someone typed, pasted or scanned. Null when it is something else. */
export function invoiceIn(typed: string): string | null {
  const text = unwrapCode(typed);
  return /^ln(bc|tb|bcrt|tbs)\d*[munp]?1[0-9a-z]+$/i.test(text) ? text.toLowerCase() : null;
}
