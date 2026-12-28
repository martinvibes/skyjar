// SPDX-License-Identifier: Apache-2.0

import { Picture } from "@/components/ui/Picture";
import access from "@/pictures/brands/access.png?inline";
import airtel from "@/pictures/brands/airtel.png?inline";
import crdb from "@/pictures/brands/crdb.png?inline";
import equity from "@/pictures/brands/equity.png?inline";
import firstbank from "@/pictures/brands/firstbank.png?inline";
import gcb from "@/pictures/brands/gcb.png?inline";
import gtbank from "@/pictures/brands/gtbank.png?inline";
import kuda from "@/pictures/brands/kuda.png?inline";
import mixx from "@/pictures/brands/mixx.png?inline";
import moniepoint from "@/pictures/brands/moniepoint.png?inline";
import mpesa from "@/pictures/brands/mpesa.png?inline";
import mtn from "@/pictures/brands/mtn.png?inline";
import nmb from "@/pictures/brands/nmb.png?inline";
import opay from "@/pictures/brands/opay.png?inline";
import palmpay from "@/pictures/brands/palmpay.png?inline";
import telecel from "@/pictures/brands/telecel.png?inline";
import uba from "@/pictures/brands/uba.png?inline";
import zamtel from "@/pictures/brands/zamtel.png?inline";
import zenith from "@/pictures/brands/zenith.png?inline";

const LOGOS: Record<string, string> = {
  "MTN Mobile Money": mtn,
  "Airtel Money": airtel,
  "M-PESA": mpesa,
  "Telecel Cash": telecel,
  "Mixx by Yas": mixx,
  "Zamtel Money": zamtel,
  GTBank: gtbank,
  "Access Bank": access,
  UBA: uba,
  "Zenith Bank": zenith,
  "First Bank": firstbank,
  OPay: opay,
  Kuda: kuda,
  Moniepoint: moniepoint,
  PalmPay: palmpay,
  "Equity Bank": equity,
  "GCB Bank": gcb,
  "CRDB Bank": crdb,
  "NMB Bank": nmb,
};

/** The logo of a bank or a mobile wallet, by the name that the API uses. */
export function PayoutLogo({ name, className }: { name: string; className: string }) {
  const src = LOGOS[name];
  return src ? <Picture src={src} alt={name} className={className} /> : null;
}
