// SPDX-License-Identifier: Apache-2.0

"use client";

import QRCode from "qrcode";
import { useMemo } from "react";

const QUIET = 3;

/** Text as a QR code: one path, sharp at any size. */
export function Qr({ text, label, className = "" }: { text: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const { size, data } = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
    const squares: string[] = [];
    data.forEach((dark, i) => dark && squares.push(`M${i % size} ${Math.floor(i / size)}h1v1h-1z`));
    return { size, path: squares.join("") };
  }, [text]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`${-QUIET} ${-QUIET} ${size + 2 * QUIET} ${size + 2 * QUIET}`}
      shapeRendering="crispEdges"
      className={`block aspect-square w-full max-w-[264px] bg-paper ${className}`}
    >
      <path d={path} className="fill-ink" />
    </svg>
  );
}

/** An invoice the way wallets scan it. In capitals the code needs fewer squares. */
export const invoiceCode = (invoice: string) => `LIGHTNING:${invoice.toUpperCase()}`;
