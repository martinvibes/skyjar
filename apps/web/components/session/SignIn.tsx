// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { Panel } from "@/components/app/ui";
import { useSession } from "@/components/session/SessionProvider";
import { browserIdentity } from "@/lib/session/browserKey";
import type { WalletChoice } from "@/lib/session/wallets";

/** The ways in. Each one ends with a wallet that only its owner can spend from. */
export function SignIn({ title = "Sign in" }: { title?: string }) {
  const { privy, hasPrivy, problem, enter } = useSession();
  return (
    <Panel title={title} note="You get your own USDC wallet on Stellar. Skyjar never sees its key, and opening it costs nothing.">
      <div className={`grid gap-8 ${hasPrivy ? "lg:grid-cols-3" : "md:grid-cols-2"}`}>
        {hasPrivy ? (
          <div className="space-y-3">
            <button type="button" className="btn-solid" disabled={!privy?.ready} onClick={privy?.login}>
              Sign in with Privy
            </button>
            <Note>
              Log in with an email or a social account. Privy keeps a Stellar wallet behind that login, so the same login opens the same
              wallet on any device.
            </Note>
          </div>
        ) : null}
        <OwnWallet first={!hasPrivy} />
        <div className="space-y-3">
          <button type="button" className="btn-ghost w-full py-3" onClick={() => void enter(browserIdentity())}>
            Use a key made in this browser
          </button>
          <Note>
            No login, for a quick try. Your browser makes a key and keeps it in its own storage, so the wallet lasts as long as this browser
            keeps its data.
          </Note>
        </div>
      </div>
      {problem ? (
        <p role="alert" className="border-t border-white/10 pt-5 text-[14px] leading-relaxed text-rose">
          {problem}
        </p>
      ) : null}
    </Panel>
  );
}

/** Connect a wallet someone already has. The list opens on demand, because
 *  finding out which wallets are here means asking each of them. */
function OwnWallet({ first }: { first: boolean }) {
  const { enter } = useSession();
  const [choices, setChoices] = useState<WalletChoice[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function look() {
    const { listWallets } = await import("@/lib/session/wallets");
    setChoices(await listWallets());
  }

  async function choose(id: string) {
    setProblem(null);
    try {
      const { connectWallet } = await import("@/lib/session/wallets");
      await enter(await connectWallet(id));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "That wallet did not answer.");
    }
  }

  return (
    <div className="space-y-3">
      <button type="button" className={first ? "btn-solid" : "btn-ghost w-full py-3"} onClick={() => void look()} aria-expanded={choices !== null}>
        Connect a Stellar wallet
      </button>
      {choices ? (
        <ul className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
          {choices.map(({ id, name, url, here }) => (
            <li key={id} className="flex items-center justify-between gap-4 py-2.5">
              <span className={`text-[14px] ${here ? "text-paper" : "text-ash"}`}>{name}</span>
              {here ? (
                <button type="button" className="btn-ghost" onClick={() => void choose(id)}>
                  Connect
                </button>
              ) : (
                <a href={url} target="_blank" rel="noreferrer" className="label-data transition hover:text-paper">
                  Get it
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <Note>{problem ? <span className="text-rose">{problem}</span> : "Use a wallet you already have. It asks you before it signs anything. Switch it to Testnet first."}</Note>
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-[13px] leading-relaxed text-pewter">{children}</p>;
}
