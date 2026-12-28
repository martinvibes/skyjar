// SPDX-License-Identifier: Apache-2.0

"use client";

import "./globals.css";
import { BrokenPage } from "@/components/BrokenPage";

/** For when the document itself fails, so this one brings its own. */
export default function GlobalError() {
  return (
    <html lang="en">
      <body className="font-sans">
        <BrokenPage />
      </body>
    </html>
  );
}
