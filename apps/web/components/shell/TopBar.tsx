// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { Wordmark } from "@/components/Logo";
import { AccountChip } from "@/components/shell/AccountChip";

/** The top of a phone: where you are, and whose wallet it is. */
export function TopBar() {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-ink/85 px-5 backdrop-blur-lg sm:px-8 seated:hidden">
      <Link href="/" aria-label="Skyjar, the home page">
        <Wordmark />
      </Link>
      <AccountChip small />
    </header>
  );
}
