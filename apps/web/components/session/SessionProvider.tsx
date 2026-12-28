// SPDX-License-Identifier: Apache-2.0

"use client";

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { SkyjarError, type Account, type Skyjar } from "@skyjar/sdk";
import type { Privy } from "@/components/session/PrivyDoor";
import { notify, type ToastId } from "@/components/ui/toast";
import { explain } from "@/lib/explain";
import { browserIdentity, hasBrowserKey } from "@/lib/session/browserKey";
import { forget, recall, remember, type Identity } from "@/lib/session/identity";
import { connect } from "@/lib/skyjar";

const PrivyDoor = dynamic(() => import("@/components/session/PrivyDoor"), { ssr: false });

/** How long to wait before trying a lost connection again. */
const RETRY_MS = 2_000;

/** Someone who is signed in. */
export type Member = {
  account: Account;
  identity: Identity;
  /** Signs with this member's key, wherever that key is kept. */
  skyjar: Skyjar;
  /** Makes sure the account can hold USDC. It takes Stellar a few seconds, once
   *  in the life of the account. After that, asking again costs nothing. True if
   *  the account was opened just now. */
  open: () => Promise<boolean>;
  /** Was signed in here before, and did not have to sign anything now. */
  returning: boolean;
};

type Session = {
  /** `starting` is looking for someone who was here before, and letting them in. */
  status: "starting" | "out" | "entering" | "in";
  member: Member | null;
  /** Null until Privy has loaded, and for good on a site without a Privy app. */
  privy: Privy | null;
  hasPrivy: boolean;
  /** Sign someone in. Throws when that does not work. */
  enter: (identity: Identity) => Promise<void>;
  leave: () => Promise<void>;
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
  const [status, setStatus] = useState<Session["status"]>("starting");
  const [member, setMember] = useState<Member | null>(null);
  const [privy, setPrivy] = useState<Privy | null>(null);
  /** Whoever is coming in or is in, so that the same person never comes in twice. */
  const current = useRef<string | null>(null);

  const enter = useCallback(async (identity: Identity) => {
    const { address } = identity.signer;
    if (current.current === address) return;
    current.current = address;
    setStatus((now) => (now === "starting" ? now : "entering"));
    try {
      const next = await signIn(identity);
      if (current.current !== address) return;
      remember(identity, next.skyjar.token);
      setMember(next);
      setStatus("in");
    } catch (error) {
      if (current.current !== address) return;
      current.current = null;
      setStatus("out");
      throw error;
    }
  }, []);

  /** For when nobody pressed anything, so nobody is waiting for the error. */
  const enterQuietly = useCallback(
    (identity: Identity) => enter(identity).catch((error: unknown) => void notify.problem(explain(error, "You could not be signed in"))),
    [enter],
  );

  // Someone who was here before comes straight back in.
  useEffect(() => {
    void (async () => {
      const last = recall();
      if (last?.via === "browser" && hasBrowserKey()) return enterQuietly(browserIdentity());
      if (last?.via === "wallet" && last.walletId) {
        const { returningWallet } = await import("@/lib/session/wallets");
        const identity = await returningWallet(last.walletId, last.address);
        if (identity) return enterQuietly(identity);
      }
      // Privy decides for itself, below.
      if (!privyAppId || last?.via !== "privy") setStatus((now) => (now === "starting" ? "out" : now));
    })();
  }, [enterQuietly, privyAppId]);

  useEffect(() => {
    if (privy?.identity) void enterQuietly(privy.identity);
    else if (privy?.ready) setStatus((now) => (now === "starting" ? "out" : now));
  }, [privy, enterQuietly]);

  const leave = useCallback(async () => {
    current.current = null;
    forget();
    setMember(null);
    setStatus("out");
    if (privy?.identity) await privy.logout();
  }, [privy]);

  const rename = useCallback(
    async (name: string) => {
      if (!member) throw new Error("Sign in first.");
      const account = await member.skyjar.setName(name);
      setMember((now) => now && { ...now, account });
      return account;
    },
    [member],
  );

  const session = useMemo<Session>(
    () => ({ status, member, privy, hasPrivy: privyAppId !== null, enter, leave, rename }),
    [status, member, privy, privyAppId, enter, leave, rename],
  );

  return (
    <SessionContext.Provider value={session}>
      {children}
      {privyAppId ? <PrivyDoor appId={privyAppId} onChange={setPrivy} /> : null}
    </SessionContext.Provider>
  );
}

/** Asks for a signature only if the session of the last visit is gone. */
async function signIn(identity: Identity): Promise<Member> {
  const last = recall();
  const skyjar = connect(identity.signer, last?.address === identity.signer.address ? last.token : undefined);
  const open = opener(skyjar);
  const known = skyjar.token ? await accountOf(skyjar) : null;
  if (known) return { identity, skyjar, open, account: known, returning: true };

  const account = await skyjar.signIn();
  // A wallet app asks its owner about each signature. Get both over with now.
  if (identity.via === "wallet") await open();
  return { identity, skyjar, open, account, returning: false };
}

/** Whose session this still is, or null when it has run out. A lost connection
 *  signs nobody out: this keeps asking until there is an answer. */
async function accountOf(skyjar: Skyjar): Promise<Account | null> {
  let lost: ToastId | null = null;
  for (;;) {
    try {
      const account = await skyjar.account();
      if (lost !== null) notify.success({ title: "You are connected again" }, lost);
      return account;
    } catch (error) {
      if (error instanceof SkyjarError && error.mayPass) {
        lost ??= notify.working({ title: explain(error).title, note: "You are still signed in. Your wallet opens as soon as there is an answer." });
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
        continue;
      }
      if (lost !== null) notify.dismiss(lost);
      if (!(error instanceof SkyjarError && error.status === 401)) throw error;
      skyjar.token = undefined;
      return null;
    }
  }
}

/** Opens the account once, however many ask. A try that failed can be made again. */
function opener(skyjar: Skyjar): () => Promise<boolean> {
  let attempt: Promise<boolean> | null = null;
  return () => {
    attempt ??= skyjar.openWallet().catch((error: unknown) => {
      attempt = null;
      throw error;
    });
    return attempt;
  };
}
