// SPDX-License-Identifier: Apache-2.0

import { Picture } from "@/components/ui/Picture";
import btc from "@/pictures/coins/btc.svg?inline";
import usdc from "@/pictures/coins/usdc.svg?inline";
import ghana from "@/pictures/flags/gh.svg?inline";
import kenya from "@/pictures/flags/ke.svg?inline";
import nigeria from "@/pictures/flags/ng.svg?inline";
import rwanda from "@/pictures/flags/rw.svg?inline";
import tanzania from "@/pictures/flags/tz.svg?inline";
import uganda from "@/pictures/flags/ug.svg?inline";
import zambia from "@/pictures/flags/zm.svg?inline";

const COINS = { USDC: usdc, sats: btc };
const FLAGS: Record<string, string> = { NGN: nigeria, KES: kenya, GHS: ghana, TZS: tanzania, UGX: uganda, RWF: rwanda, ZMW: zambia };

/** The coin that an amount is in. */
export function Coin({ of, className = "h-[22px] w-[22px]" }: { of: keyof typeof COINS; className?: string }) {
  return <Picture src={COINS[of]} className={className} />;
}

/** The flag of the country that a currency is from. */
export function Flag({ currency, className = "h-11 w-11" }: { currency: string; className?: string }) {
  const src = FLAGS[currency];
  return src ? <Picture src={src} className={`rounded-pill ${className}`} /> : null;
}
