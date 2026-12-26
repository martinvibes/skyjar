// SPDX-License-Identifier: Apache-2.0

"use client";

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { SkyjarError, type Account, type Skyjar } from "@skyjar/sdk";
import type { Privy } from "@/components/session/PrivyDoor";
import { browserIdentity, hasBrowserKey } from "@/lib/session/browserKey";
import { forget, recall, remember, type Identity } from "@/lib/session/identity";
import { connect } from "@/lib/skyjar";

const PrivyDoor = dynamic(() => import("@/components/session/PrivyDoor"), { ssr: false });

const BALANCE_MS = 8_000;

/** Someone with an open wallet. */
export type Member = {
  account: Account;
  identity: Identity;
  /** Signs with this member's key, wherever that key is kept. */
  skyjar: Skyjar;
  /** USDC in stroops. Null until Stellar has answered. */
  balance: bigint | null;
};

type Status =
  /** Looking for someone who was here before. */
  | "starting"
  | "out"
  /** Making the account ready and signing in. */
  | "opening"
  | "in";

type Session = {
  status: Status;
  member: Member | null;
  /** Why the last sign-in did not work. */
  problem: string | null;
  /** Null when this site has no Privy app. */
  privy: Privy | null;
  hasPrivy: boolean;
  enter: (identity: Identity) => Promise<void>;
  leave: () => Promise<void>;
  /** Read the balance again. Call it after anything that moves money. */
  refresh: () => Promise<void>;
  rename: (name: string) => Promise<Account>;
};

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside <SessionProvider>.");
  return session;
}

/** Who is using the app, and the wallet that is theirs. Everyone gets their
 *  own: through Privy, a Stellar wallet they have, or a key in this browser. */
export function SessionProvider({ privyAppId, children }: { privyAppId: string | null; children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("starting");
  const [member, setMember] = useState<Omit<Member, "balance"> | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [privy, setPrivy] = useState<Privy | null>(null);
  /** Whoever is coming in or is in, so that the same person never comes in twice. */
  const current = useRef<string | null>(null);

  const enter = useCallback(async (identity: Identity) => {
    const { address } = identity.signer;
    if (current.current === address) return;
    current.current = address;
    setStatus("opening");
    setProblem(null);
    try {
      const opened = await open(identity);
      if (current.current !== address) return;
      remember(identity, opened.skyjar.token);
      setBalance(null);
      setMember({ identity, ...opened });
      setStatus("in");
    } catch (error) {
      if (current.current !== address) return;
      current.current = null;
      setProblem(error instanceof Error ? error.message : "Your wallet could not be opened. Try again.");
      setStatus("out");
    }
  }, []);

  // Someone who was here before comes straight back in.
  useEffect(() => {
    void (async () => {
      const last = recall();
      if (last?.via === "browser" && hasBrowserKey()) return enter(browserIdentity());
      if (last?.via === "wallet" && last.walletId) {
        const { returningWallet } = await import("@/lib/session/wallets");
        const identity = await returningWallet(last.walletId, last.address);
        if (identity) return enter(identity);
      }
      // Privy decides for itself, below.
      if (!privyAppId || last?.via !== "privy") setStatus((now) => (now === "starting" ? "out" : now));
    })();
  }, [enter, privyAppId]);

  useEffect(() => {
    if (privy?.identity) void enter(privy.identity);
    else if (privy?.ready) setStatus((now) => (now === "starting" ? "out" : now));
  }, [privy, enter]);

  const skyjar = member?.skyjar;
  const refresh = useCallback(async () => {
    if (!skyjar) return;
    const latest = await skyjar.balance().catch(() => null);
    if (latest !== null && current.current === skyjar.address) setBalance(latest);
  }, [skyjar]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, BALANCE_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const leave = useCallback(async () => {
    current.current = null;
    forget();
    setMember(null);
    setBalance(null);
    setProblem(null);
    setStatus("out");
    if (privy?.identity) await privy.logout();
  }, [privy]);

  const rename = useCallback(
    async (name: string) => {
      if (!skyjar) throw new Error("Sign in first.");
      const account = await skyjar.setName(name);
      setMember((now) => now && { ...now, account });
      return account;
    },
    [skyjar],
  );

  const session = useMemo<Session>(
    () => ({
      status,
      member: member && { ...member, balance },
      problem: problem ?? privy?.problem ?? null,
      privy,
      hasPrivy: privyAppId !== null,
      enter,
      leave,
      refresh,
      rename,
    }),
    [status, member, balance, problem, privy, privyAppId, enter, leave, refresh, rename],
  );

  return (
    <SessionContext.Provider value={session}>
      {children}
      {privyAppId ? <PrivyDoor appId={privyAppId} onChange={setPrivy} /> : null}
    </SessionContext.Provider>
  );
}

/** Get someone's account ready and sign them in. Asks for signatures only if
 *  the last visit's session is gone. */
async function open({ signer }: Identity): Promise<{ skyjar: Skyjar; account: Account }> {
  const last = recall();
  const skyjar = connect(signer, last?.address === signer.address ? last.token : undefined);
  if (skyjar.token) {
    try {
      return { skyjar, account: await skyjar.account() };
    } catch (error) {
      if (!(error instanceof SkyjarError && error.status === 401)) throw error;
      skyjar.token = undefined;
    }
  }
  await skyjar.openWallet();
  return { skyjar, account: await skyjar.signIn() };
}
