// SPDX-License-Identifier: Apache-2.0

import { bech32 } from "@scure/base";
import { utf8 } from "@skyjar/sdk";

/** A Lightning address as wallets scan it: the page behind it, in bech32
 *  (LUD-01 and LUD-16). In capitals the QR code needs fewer squares. */
export function addressCode(lightningAddress: string): string {
  const [name, host] = lightningAddress.split("@");
  const scheme = host?.startsWith("localhost") ? "http" : "https";
  const page = utf8(`${scheme}://${host}/.well-known/lnurlp/${name}`);
  return `LIGHTNING:${bech32.encode("lnurl", bech32.toWords(page), false).toUpperCase()}`;
}
