// SPDX-License-Identifier: Apache-2.0

"use client";

import QRCode from "qrcode";
import { useMemo } from "react";
import { Logo } from "@/components/Logo";

const QUIET = 3;

/** Text as a QR code: one path, sharp at any size. `marked` puts the kite in
 *  the middle, and a stronger code around it makes up for the squares it hides. */
export function Qr({ text, label, marked = false }: { text: string; label: string; marked?: boolean }) {
  const { size, path } = useMemo(() => {
    const { size, data } = QRCode.create(text, { errorCorrectionLevel: marked ? "Q" : "M" }).modules;
    const squares: string[] = [];
    data.forEach((dark, i) => dark && squares.push(`M${i % size} ${Math.floor(i / size)}h1v1h-1z`));
    return { size, path: squares.join("") };
  }, [text, marked]);

  return (
    <div role="img" aria-label={label} className="relative mx-auto aspect-square w-full max-w-[248px] overflow-hidden rounded-[24px] bg-paper">
      <svg aria-hidden viewBox={`${-QUIET} ${-QUIET} ${size + 2 * QUIET} ${size + 2 * QUIET}`} shapeRendering="crispEdges" className="block h-full w-full">
        <path d={path} className="fill-ink" />
      </svg>
      {marked ? (
        <span className="absolute inset-0 m-auto grid h-[19%] w-[19%] place-items-center rounded-[10px] bg-paper">
          <Logo className="h-[88%] w-[88%]" />
        </span>
      ) : null}
    </div>
  );
}

/** An invoice the way wallets scan it. In capitals the code needs fewer squares. */
export const invoiceCode = (invoice: string) => `LIGHTNING:${invoice.toUpperCase()}`;
