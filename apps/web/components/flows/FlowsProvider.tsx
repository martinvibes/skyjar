// SPDX-License-Identifier: Apache-2.0

"use client";

import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ComponentType, type LazyExoticComponent } from "react";
import type { FlowName, FlowProps } from "@/components/flows/flows";
import { useSession, type Member } from "@/components/session/SessionProvider";
import { Spinner } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";

/** Each flow is a file of its own, so that a screen does not wait for the code of all of them. */
const FILES: { [Name in FlowName]: () => Promise<{ default: ComponentType<FlowProps[Name]> }> } = {
  signIn: () => import("@/components/flows/SignInFlow"),
  send: () => import("@/components/flows/SendFlow"),
  airtime: () => import("@/components/flows/AirtimeFlow"),
  pay: () => import("@/components/flows/PayFlow"),
  address: () => import("@/components/flows/AddressFlow"),
  ask: () => import("@/components/flows/AskFlow"),
  link: () => import("@/components/flows/LinkFlow"),
  record: () => import("@/components/flows/RecordFlow"),
  cheat: () => import("@/components/flows/CheatFlow"),
  claim: () => import("@/components/flows/ClaimFlow"),
  rename: () => import("@/components/flows/RenameFlow"),
  key: () => import("@/components/flows/KeyFlow"),
  leave: () => import("@/components/flows/LeaveFlow"),
  network: () => import("@/components/flows/NetworkFlow"),
  more: () => import("@/components/flows/MoreFlow"),
};

type AnyFlow = ComponentType<FlowProps[FlowName]>;

const FLOWS = Object.fromEntries(
  Object.entries(FILES).map(([name, load]) => [name, lazy(load as () => Promise<{ default: AnyFlow }>)]),
) as Record<FlowName, LazyExoticComponent<AnyFlow>>;

type Flows = {
  /** Puts a sheet over the page, or something else in the one that is there. */
  open: <Name extends FlowName>(
    name: Name,
    ...props: Partial<FlowProps[Name]> extends FlowProps[Name] ? [FlowProps[Name]?] : [FlowProps[Name]]
  ) => void;
  close: () => void;
  isOpen: boolean;
};

const FlowsContext = createContext<Flows | null>(null);

export function useFlows(): Flows {
  const flows = useContext(FlowsContext);
  if (!flows) throw new Error("useFlows must be used inside <FlowsProvider>.");
  return flows;
}

/** For what only someone with a wallet can do: does it, or lets them sign in first and then does it. */
export function useGate(): (go: (member: Member) => void) => void {
  const { member } = useSession();
  const { open } = useFlows();
  return useCallback((go) => (member ? go(member) : open("signIn", { then: go })), [member, open]);
}

/** Whoever is signed in. For flows that open behind a gate. */
export function useMember(): Member {
  const { member } = useSession();
  if (!member) throw new Error("Sign in first.");
  return member;
}

type Shown = { name: FlowName; props: FlowProps[FlowName]; turn: number };

/** The one sheet that everything in the app happens in. */
export function FlowsProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);

  const open = useCallback((name: FlowName, props: FlowProps[FlowName] = {}) => {
    setShown((before) => ({ name, props, turn: (before?.turn ?? 0) + 1 }));
    setOpen(true);
  }, []) as Flows["open"];
  const close = useCallback(() => setOpen(false), []);
  const flows = useMemo(() => ({ open, close, isOpen }), [open, close, isOpen]);

  useEffect(fetchWhenIdle, []);

  const Flow = shown && FLOWS[shown.name];
  return (
    <FlowsContext.Provider value={flows}>
      {children}
      <Sheet open={isOpen} onClose={close} onClosed={() => setShown(null)}>
        {Flow ? (
          <div key={shown.turn} className="animate-appear">
            <Suspense fallback={<Fetching />}>
              <Flow {...shown.props} />
            </Suspense>
          </div>
        ) : null}
      </Sheet>
    </FlowsContext.Provider>
  );
}

/** Once the page has nothing better to do, get the code of the flows, so that they open at once. */
function fetchWhenIdle() {
  const timer = setTimeout(() => Object.values(FILES).forEach((load) => void load().catch(() => undefined)), 1_200);
  return () => clearTimeout(timer);
}

function Fetching() {
  return (
    <div className="grid h-64 place-items-center text-ash">
      <Spinner className="h-6 w-6" />
    </div>
  );
}
