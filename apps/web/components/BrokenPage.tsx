// SPDX-License-Identifier: Apache-2.0

"use client";

import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/Button";

/** What people see when a page fails, instead of the browser's bare words. */
export function BrokenPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-ink px-6 text-center text-paper">
      <div className="flex max-w-[380px] flex-col items-center">
        <Logo className="h-14 w-14" />
        <h1 className="mt-6 text-[24px] font-semibold tracking-[-0.02em]">This page didn&rsquo;t load</h1>
        <p className="mb-7 mt-2.5 text-[16px] leading-relaxed text-pewter">Your wallet and your payments are fine. Load the page again and carry on.</p>
        <Button onClick={() => window.location.reload()}>Load it again</Button>
      </div>
    </main>
  );
}
