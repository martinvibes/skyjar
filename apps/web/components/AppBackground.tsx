// SPDX-License-Identifier: Apache-2.0

import Image from "next/image";
import metallic from "./metallic.png";

/** The metal of the landing page, far behind the app. It holds still, so that
 *  scrolling and typing never have to wait for it. */
export function AppBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <Image src={metallic} alt="" fill sizes="100vw" className="object-cover opacity-25" />
      <div className="absolute inset-0 bg-gradient-to-b from-ink/60 via-ink/95 to-ink" />
    </div>
  );
}
