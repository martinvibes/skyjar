// SPDX-License-Identifier: Apache-2.0

import Link from "next/link";
import { AppBackground } from "@/components/AppBackground";
import { Wordmark } from "@/components/Logo";
import { ActionFeed } from "@/components/app/ActionFeed";
import { APP_HOME } from "@/lib/places";

// Chrome for a page that is sent to people who have never heard of Skyjar: who
// is asking, how to pay, and nothing else to click on.
export default function PayLayout({ children }: { children: React.ReactNode }) {
  return (
    <ActionFeed>
      <div className="relative flex min-h-screen flex-col bg-ink text-paper">
        <AppBackground />
        <header className="relative z-10 border-b border-white/10 bg-ink/80 backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1080px] items-center justify-between gap-4 px-6 py-4">
            <Link href="/" aria-label="What Skyjar is">
              <Wordmark />
            </Link>
            <Link href={APP_HOME} className="btn-ghost">
              Get paid like this
            </Link>
          </div>
        </header>
        <main className="relative z-10 mx-auto w-full max-w-[1080px] flex-1 px-6 py-12 sm:py-16">{children}</main>
        <footer className="relative z-10 border-t border-white/10">
          <p className="mx-auto max-w-[1080px] px-6 py-6 text-[13px] leading-relaxed text-ash">
            <span className="font-semibold text-amber">Test money.</span> This runs on test networks. Do not send real bitcoin.
          </p>
        </footer>
      </div>
    </ActionFeed>
  );
}
