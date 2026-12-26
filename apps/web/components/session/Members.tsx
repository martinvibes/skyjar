// SPDX-License-Identifier: Apache-2.0

"use client";

import { Panel } from "@/components/app/ui";
import { SignIn } from "@/components/session/SignIn";
import { useSession, type Member } from "@/components/session/SessionProvider";

/** Shows a screen to someone who is signed in, and the ways in to everyone else. */
export function Members({ children }: { children: (member: Member) => React.ReactNode }) {
  const { status, member } = useSession();
  if (member) return <>{children(member)}</>;
  if (status === "out") return <SignIn title="Sign in to use this" />;
  if (status === "starting") return <div className="card h-56" aria-busy="true" />;
  return (
    <Panel title="Opening your wallet" note="Stellar is making room for USDC in your account. This happens once and takes about five seconds.">
      <div className="beam h-[2px] w-full bg-white/[0.06] text-mint" role="status" aria-label="Opening your wallet" />
    </Panel>
  );
}
