// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect } from "react";
import { LiveValue } from "@/components/LiveValue";
import { useFlows, useGate } from "@/components/flows/FlowsProvider";
import { History } from "@/components/money/History";
import { useMoney } from "@/components/session/MoneyProvider";
import { useSession, type Member } from "@/components/session/SessionProvider";
import { Coin } from "@/components/ui/Money";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CopySign } from "@/components/ui/Copy";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Card, Glow, RowButton } from "@/components/ui/Page";
import { usdcOf } from "@/lib/format";
import { hueOf } from "@/lib/places";
import { hasArrived, type Transfer } from "@/lib/words";

/** How many lines of the activity fit next to the rest. */
const LATEST = 8;

export function WalletScreen() {
  const { status, member } = useSession();
  useInvitation();
  return (
    <div className="space-y-14">
      <header className="relative">
        <Glow hue={hueOf("wallet")} />
        {member ? <Purse member={member} /> : status === "starting" ? <Looking /> : <Welcome />}
      </header>
      <div className="grid gap-12 lg:grid-cols-12 lg:gap-14">
        <Tour />
        <History
          title="Activity"
          most={LATEST}
          empty={{ icon: "wallet", title: "Nothing here yet", note: "Whatever you send and receive shows up here." }}
          className="lg:col-span-7 lg:last:first:col-span-12"
        />
      </div>
    </div>
  );
}

let invited = false;

/** Someone who has just arrived is asked in once. After that it is up to them. */
function useInvitation() {
  const { status } = useSession();
  const { open } = useFlows();
  useEffect(() => {
    if (invited || (status !== "out" && status !== "in")) return;
    invited = true;
    if (status === "out") open("signIn");
  }, [status, open]);
}

/** What is in the wallet, and the things people do with it. */
function Purse({ member }: { member: Member }) {
  const { balance, getTestDollars } = useMoney();
  const { open } = useFlows();
  const { lightningAddress } = member.account;
  return (
    <div className="animate-appear">
      <h1 className="text-[15.5px] text-pewter">Your balance</h1>
      <p className="mt-1.5 flex items-baseline gap-3 text-[58px] font-medium leading-none tracking-[-0.045em] tabular-nums sm:text-[80px]">
        {balance === null ? <span aria-hidden className="skeleton !h-[0.8em] !w-[3em] rounded-field" /> : <LiveValue value={usdcOf(balance)} />}
        <span className="whitespace-nowrap text-[20px] tracking-normal text-ash sm:text-[24px]">
          <Coin of="USDC" className="mr-2 inline-block h-[1.15em] w-[1.15em] align-[-0.2em]" />
          USDC
        </span>
      </p>
      <p className="mt-4 flex items-center gap-1 text-[15.5px] text-pewter">
        <span className="min-w-0 truncate">{lightningAddress}</span>
        <CopySign text={lightningAddress} what="your Lightning address" />
      </p>
      <div className="mt-8 flex justify-between gap-2 sm:justify-start sm:gap-8">
        <Act first icon="out" label="Send" onClick={() => open("send")} />
        <Act icon="in" label="Receive" onClick={() => open("address")} />
        <Act icon="phone" label="Airtime" onClick={() => open("airtime")} />
        <Act icon="link" label="New link" onClick={() => open("link")} />
        <Act icon="plus" label="Test dollars" onClick={getTestDollars} />
      </div>
    </div>
  );
}

function Act({ icon, label, onClick, first = false }: { icon: IconName; label: string; onClick: () => void; first?: boolean }) {
  return (
    <button type="button" onClick={onClick} className="group flex w-[62px] flex-col items-center gap-2.5 text-[13px] font-medium text-smoke transition hover:text-paper sm:w-[76px] sm:text-[14px]">
      <span
        className={`grid h-[58px] w-[58px] place-items-center rounded-pill transition duration-200 ease-glide group-active:scale-90 sm:h-16 sm:w-16 ${first ? "bg-paper text-ink group-hover:bg-smoke" : "bg-white/[0.08] text-paper group-hover:bg-white/[0.15]"}`}
      >
        <Icon name={icon} className="h-6 w-6" />
      </span>
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

function Looking() {
  return (
    <div aria-busy="true" className="flex flex-col items-start gap-6">
      <span className="skeleton !h-5 !w-28 rounded-pill" />
      <span className="skeleton !h-16 !w-72 rounded-field" />
      <span className="skeleton !h-5 !w-56 rounded-pill" />
    </div>
  );
}

/** For someone without a wallet. */
function Welcome() {
  const { open } = useFlows();
  return (
    <div className="animate-appear">
      <h1 className="max-w-[14ch] text-[44px] font-medium leading-[1.04] tracking-[-0.04em] sm:text-[66px]">Dollars that pay anyone on Lightning</h1>
      <p className="mt-5 max-w-[33rem] text-[17px] leading-[27px] text-pewter">
        Get a wallet, and a Lightning address of your own. It takes a few seconds, and there are 100 test dollars in it to start with.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button onClick={() => open("signIn")}>Sign in</Button>
        <ButtonLink look="soft" href="/docs">
          How it works
        </ButtonLink>
      </div>
    </div>
  );
}

const SHOP = { to: "shop", amount: "2" };

type Move = { icon: IconName; hue: string; title: string; note: string; done: (transfer: Transfer) => boolean; go: () => void };

/** The whole product in four moves. Each one ticks itself off, and with the last one the list goes. */
function Tour() {
  const { activity } = useMoney();
  const { open } = useFlows();
  const gate = useGate();

  const moves: Move[] = [
    {
      icon: "out",
      hue: hueOf("send"),
      title: "Pay a shop on Lightning",
      note: "It only takes bitcoin. You pay in dollars.",
      done: (transfer) => transfer.type === "payment" && transfer.kind === "lightning" && hasArrived(transfer),
      go: () => open("send", { draft: SHOP }),
    },
    {
      icon: "in",
      hue: hueOf("receive"),
      title: "Get paid in bitcoin",
      note: "Someone sends sats, and you get dollars.",
      done: (transfer) => transfer.type === "incoming" && hasArrived(transfer),
      go: () => open("ask"),
    },
    {
      icon: "shield",
      hue: hueOf("provider"),
      title: "Watch a provider do nothing",
      note: "Your money comes back, with some of its own.",
      done: (transfer) => transfer.type === "payment" && transfer.drill && transfer.state === "refunded",
      go: () => open("send", { draft: { ...SHOP, drill: true } }),
    },
    {
      icon: "alert",
      hue: hueOf("cash-out"),
      title: "Catch a provider that steals",
      note: "A receipt makes the contract take it back.",
      done: ({ type, state }) => type === "incoming" && state === "made_good",
      go: () => open("cheat"),
    },
  ];
  const done = moves.map((move) => activity?.some(move.done) ?? false);
  const count = done.filter(Boolean).length;
  if (count === moves.length) return null;

  return (
    <section className="lg:col-span-5">
      <Card>
        <h2 className="text-[19px] font-semibold tracking-tight">See it work</h2>
        <p className="mt-1 text-[14.5px] leading-[22px] text-ash">The last two are why there is a contract.</p>
        <div role="progressbar" aria-label="Moves you have made" aria-valuenow={count} aria-valuemin={0} aria-valuemax={moves.length} className="my-5 flex gap-1.5">
          {moves.map(({ title }, index) => (
            <span key={title} className={`h-1 flex-1 rounded-pill transition-colors duration-700 ${index < count ? "bg-mint" : "bg-white/[0.1]"}`} />
          ))}
        </div>
        {moves.map(({ icon, hue, title, note, go }, index) => (
          <RowButton key={title} icon={done[index] ? "check" : icon} hue={done[index] ? hueOf("wallet") : hue} title={title} note={note} onClick={() => gate(go)} />
        ))}
      </Card>
    </section>
  );
}
