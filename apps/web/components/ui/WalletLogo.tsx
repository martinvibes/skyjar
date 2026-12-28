// SPDX-License-Identifier: Apache-2.0

import { Picture } from "@/components/ui/Picture";
import hana from "@/pictures/wallets/hana.png?inline";
import klever from "@/pictures/wallets/klever.png?inline";
import onekey from "@/pictures/wallets/onekey.png?inline";
import scopuly from "@/pictures/wallets/scopuly.png?inline";
import varial from "@/pictures/wallets/varial.png?inline";

const LOGOS: Record<string, string> = { hana, klever, onekey, scopuly, varial };

/** The logo of a Stellar wallet, by the id that Stellar Wallets Kit gives it. */
export function WalletLogo({ id, className }: { id: string; className: string }) {
  const src = LOGOS[id];
  return src ? <Picture src={src} className={className} /> : null;
}
