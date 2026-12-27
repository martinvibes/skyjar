// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { AppBackground } from "@/components/AppBackground";
import { Wordmark } from "@/components/Logo";
import { ButtonLink } from "@/components/ui/Button";
import { Toasts } from "@/components/ui/toast";
import { APP_HOME } from "@/lib/places";

// Chrome for a page that is sent to people who have never heard of Skyjar: who
// is asking, how to pay, and nothing else to press.
export default function PayLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col bg-ink text-paper">
      <AppBackground />
      <header className="relative z-10 flex h-[84px] items-center justify-between gap-4 px-5 sm:px-8">
        <Link href="/" aria-label="What Skyjar is">
          <Wordmark />
        </Link>
        <ButtonLink look="soft" size="sm" href={APP_HOME}>
          Get paid like this
        </ButtonLink>
      </header>
      <main className="relative z-10 grid flex-1 place-items-center px-4 pb-16 pt-4">{children}</main>
      <footer className="relative z-10 px-6 pb-7 text-center text-[13.5px] text-ash">This is a test network. Do not send real bitcoin.</footer>
      <Toasts />
    </div>
  );
}
