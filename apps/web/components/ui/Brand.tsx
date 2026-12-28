// SPDX-License-Identifier: Apache-2.0

import Image from "next/image";

/** Whose logo is in which file of public/brands, by the names that the API uses. */
const LOGOS: Record<string, string> = {
  MTN: "mtn",
  Airtel: "airtel",
  Glo: "glo",
  T2: "t2",
  "MTN Mobile Money": "mtn",
  "Airtel Money": "airtel",
  "M-PESA": "mpesa",
  "Telecel Cash": "telecel",
  "Mixx by Yas": "mixx",
  "Zamtel Money": "zamtel",
  GTBank: "gtbank",
  "Access Bank": "access",
  UBA: "uba",
  "Zenith Bank": "zenith",
  "First Bank": "firstbank",
  OPay: "opay",
  Kuda: "kuda",
  Moniepoint: "moniepoint",
  PalmPay: "palmpay",
  "Equity Bank": "equity",
  "GCB Bank": "gcb",
  "CRDB Bank": "crdb",
  "NMB Bank": "nmb",
};

export const hasLogo = (name: string): boolean => name in LOGOS;

/** A company's own logo. `alone` when its name is not written next to it. */
export function Brand({ name, alone = false, className = "h-8 w-8 rounded-[10px]" }: { name: string; alone?: boolean; className?: string }) {
  if (!hasLogo(name)) return null;
  return <Image src={`/brands/${LOGOS[name]}.png`} alt={alone ? name : ""} title={name} width={128} height={128} unoptimized className={`shrink-0 ${className}`} />;
}

/** The same with its name, for the end of a line. */
export function Named({ brand }: { brand: string }) {
  return (
    <span className="inline-flex items-baseline gap-2">
      <Brand name={brand} className="-my-1 h-6 w-6 self-center rounded-[7px]" />
      {brand}
    </span>
  );
}

/** The flag of the country a currency is from. Its code starts with the country's: NGN is from ng. */
export function Flag({ currency, className = "h-11 w-11" }: { currency: string; className?: string }) {
  return <Image src={`/flags/${currency.slice(0, 2).toLowerCase()}.svg`} alt="" width={128} height={128} unoptimized className={`shrink-0 rounded-pill ${className}`} />;
}

const COINS = { USDC: "usdc", sats: "btc" };

/** The coin that an amount is in. */
export function Coin({ of, className = "h-[22px] w-[22px]" }: { of: keyof typeof COINS; className?: string }) {
  return <Image src={`/brands/${COINS[of]}.svg`} alt="" width={64} height={64} unoptimized className={`shrink-0 ${className}`} />;
}
