// SPDX-License-Identifier: Apache-2.0

import { Picture } from "@/components/ui/Picture";
import airtel from "@/pictures/brands/airtel.png?inline";
import glo from "@/pictures/brands/glo.png?inline";
import mtn from "@/pictures/brands/mtn.png?inline";
import t2 from "@/pictures/brands/t2.png?inline";

const LOGOS: Record<string, string> = { MTN: mtn, Airtel: airtel, Glo: glo, T2: t2 };

/** The logo of a mobile operator, by the name that the API uses, or `other` for one that is not here. */
export function OperatorLogo({ name, className, other = null }: { name?: string; className: string; other?: React.ReactNode }) {
  const src = name && LOGOS[name];
  return src ? <Picture src={src} className={className} /> : other;
}

/** An operator with its logo, for the end of a line. */
export function Operator({ name }: { name: string }) {
  return (
    <span className="inline-flex items-baseline gap-2">
      <OperatorLogo name={name} className="-my-1 h-6 w-6 self-center rounded-[7px]" />
      {name}
    </span>
  );
}
