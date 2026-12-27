// SPDX-License-Identifier: Apache-2.0

import { AppBackground } from "@/components/AppBackground";
import { PageTransition } from "@/components/PageTransition";
import { FlowsProvider } from "@/components/flows/FlowsProvider";
import { MoneyProvider } from "@/components/session/MoneyProvider";
import { SessionProvider } from "@/components/session/SessionProvider";
import { PlaceKeys } from "@/components/shell/PlaceKeys";
import { Sidebar } from "@/components/shell/Sidebar";
import { TabBar } from "@/components/shell/TabBar";
import { TopBar } from "@/components/shell/TopBar";
import { PAGE_ID } from "@/components/ui/Sheet";
import { Toasts } from "@/components/ui/toast";
import { PRIVY_APP_ID } from "@/lib/site";

export const metadata = {
  title: { template: "%s · Skyjar", default: "Skyjar" },
};

/** The app: who you are, what you have, the one sheet things happen in, and
 *  around the open screen a list of the others. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider privyAppId={PRIVY_APP_ID}>
      <MoneyProvider>
        <FlowsProvider>
          <div id={PAGE_ID} className="relative min-h-screen bg-ink text-paper seated:grid seated:grid-cols-[232px_minmax(0,1fr)]">
            <AppBackground />
            <PlaceKeys />
            <Sidebar />
            <div className="relative z-10 min-w-0 overflow-x-clip">
              <TopBar />
              <main className="mx-auto w-full max-w-[1080px] px-5 pb-32 pt-6 sm:px-8 seated:pb-20 seated:pt-14">
                <PageTransition>{children}</PageTransition>
              </main>
            </div>
            <TabBar />
          </div>
        </FlowsProvider>
        <Toasts />
      </MoneyProvider>
    </SessionProvider>
  );
}
