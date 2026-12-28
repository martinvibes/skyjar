// SPDX-License-Identifier: Apache-2.0

"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Skyjar } from "@skyjar/sdk";
import { useSession, type Member } from "@/components/session/SessionProvider";
import { notify } from "@/components/ui/toast";
import { explain, type Trouble } from "@/lib/explain";
import { explore } from "@/lib/skyjar";
import { hasEnded, idOf, isMoving, newsOf, type Transfer } from "@/lib/words";

/** How often to look while nothing is going on, and while something is. */
const CALM_MS = 6_000;
const BUSY_MS = 1_500;

type Money = {
  /** USDC, in stroops. Null until Stellar has answered. */
  balance: bigint | null;
  /** Everything sent and received, newest first. Null until the first answer. */
  activity: Transfer[] | null;
  /** Why the last look did not work. What was there before stays. */
  problem: Trouble | null;
  /** Look again now. */
  refresh: () => Promise<void>;
  getTestDollars: () => void;
  /** Payments that are on screen already, so that their news needs no toast. */
  watched: Set<string>;
};

const MoneyContext = createContext<Money | null>(null);

export function useMoney(): Money {
  const money = useContext(MoneyContext);
  if (!money) throw new Error("useMoney must be used inside <MoneyProvider>.");
  return money;
}

/** What the member has, and what is happening to it. Whatever comes in or goes
 *  wrong is said from the corner, on any screen. */
export function MoneyProvider({ children }: { children: React.ReactNode }) {
  const { member } = useSession();
  const [balance, setBalance] = useState<bigint | null>(null);
  const [activity, setActivity] = useState<Transfer[] | null>(null);
  const [problem, setProblem] = useState<Trouble | null>(null);
  const [watched] = useState(() => new Set<string>());
  /** Who `balance` and `activity` are about, and how their payments stood at the last look. */
  const about = useRef<{ skyjar?: Skyjar; states?: Map<string, string> }>({});
  const skyjar = member?.skyjar;

  const refresh = useCallback(async () => {
    if (!skyjar) return;
    const [records, dollars] = await Promise.all([
      skyjar.activity().catch((error: unknown) => explain(error, "Your activity could not be loaded")),
      skyjar.balance().catch(() => null),
    ]);
    if (about.current.skyjar !== skyjar) return;
    if (dollars !== null) setBalance(dollars);
    if ("title" in records) return setProblem(records);
    setProblem(null);
    setActivity(records);
    tellNews(records, about.current.states, watched, skyjar.address);
    about.current.states = new Map(records.map((record) => [idOf(record), record.state]));
  }, [skyjar, watched]);

  useEffect(() => {
    about.current = { skyjar };
    setActivity(null);
    setProblem(null);
    setBalance(null);
    void refresh();
  }, [skyjar, refresh]);

  const busy = activity?.some(isMoving) ?? false;
  useEffect(() => {
    if (!skyjar) return;
    const look = () => document.visibilityState === "visible" && void refresh();
    const timer = setInterval(look, busy ? BUSY_MS : CALM_MS);
    // Somebody who comes back, or whose connection does, does not have to wait for the next look.
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("online", look);
    };
  }, [skyjar, refresh, busy]);

  const getTestDollars = useCallback(() => {
    if (!skyjar) return;
    void notify.during({
      doing: "Getting 100 test dollars for you",
      work: async () => {
        const { hash } = await skyjar.sandbox.usdc();
        await refresh();
        return { title: "100 test dollars are in your wallet", link: { label: "See it on Stellar", href: explore.tx(hash) } };
      },
      failed: "No test dollars this time",
      retry: true,
    });
  }, [skyjar, refresh]);

  useOpening(member, refresh);

  const money = useMemo<Money>(
    () => ({ balance, activity, problem, refresh, getTestDollars, watched }),
    [balance, activity, problem, refresh, getTestDollars, watched],
  );
  return <MoneyContext.Provider value={money}>{children}</MoneyContext.Provider>;
}

/** Gets the account ready while its owner looks around. Someone new also finds
 *  their first test dollars in it. */
function useOpening(member: Member | null, refresh: () => Promise<void>) {
  const { skyjar, open, returning } = member ?? {};
  useEffect(() => {
    if (!skyjar || !open) return;
    const welcome = () =>
      void notify.during({
        doing: "Opening your account on Stellar",
        work: async () => {
          await open();
          if (!(await isEmpty(skyjar))) return { title: "Welcome back" };
          await skyjar.sandbox.usdc();
          await refresh();
          return { title: "Your wallet is ready", note: "There are 100 test dollars in it. They are worth nothing outside this test." };
        },
        failed: "Your account is not open yet",
        retry: true,
      });
    if (!returning) return welcome();
    // Most accounts are open by now, so there is nothing to say. If this fails, whatever
    // moves money tries again first, and says so if that fails too.
    open().then((opened) => opened && welcome(), () => undefined);
  }, [skyjar, open, returning, refresh]);
}

async function isEmpty(skyjar: Skyjar): Promise<boolean> {
  const [{ sandbox }, activity, balance] = await Promise.all([skyjar.status(), skyjar.activity(), skyjar.balance()]);
  return sandbox.usdc && activity.length === 0 && balance === 0n;
}

/** Say what has ended since the last look. The first look is no news. */
function tellNews(records: Transfer[], before: Map<string, string> | undefined, watched: Set<string>, address: string) {
  if (!before) return;
  for (const record of records) {
    const state = before.get(idOf(record));
    const isNew = hasEnded(record) && (state === undefined || !hasEnded({ state }));
    if (!isNew || watched.has(idOf(record))) continue;
    const news = newsOf(record, address);
    if (news) notify[news.kind](news.notice);
  }
}

/** Marks a payment as being on screen for as long as the caller is. If that ends
 *  before the payment does, its ending comes as a toast. */
export function useOnScreen(id: string | null, over: boolean) {
  const { watched } = useMoney();
  const ended = useRef(over);
  ended.current = over;
  useEffect(() => {
    if (!id) return;
    watched.add(id);
    return () => {
      if (!ended.current) watched.delete(id);
    };
  }, [id, watched]);
}
