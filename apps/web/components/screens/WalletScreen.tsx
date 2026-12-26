// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { isFinal, type Incoming, type Payment } from "@skyjar/sdk";
import { ActionButton } from "@/components/app/ActionButton";
import { Steps, type Step } from "@/components/app/Steps";
import { PageHeader, Panel, Stats, Tag } from "@/components/app/ui";
import { AccountStrip } from "@/components/session/AccountStrip";
import { Members } from "@/components/session/Members";
import { useSession, type Member } from "@/components/session/SessionProvider";
import { History, useActivity } from "@/components/payment/History";
import type { Action } from "@/lib/action";
import { usdcOf } from "@/lib/format";
import { hueOf } from "@/lib/places";
import { explore } from "@/lib/skyjar";
import { movedBy } from "@/lib/words";

export function WalletScreen() {
  return (
    <div className="space-y-12">
      <PageHeader
        kicker="Your money"
        title="Wallet"
        hue={hueOf("wallet")}
        lede="Digital dollars on Stellar that can pay anyone on Lightning, and an address any Lightning wallet can pay you at."
      />
      <Members>{(member) => <Desk member={member} />}</Members>
    </div>
  );
}

function Desk({ member }: { member: Member }) {
  const activity = useActivity(member);
  const records = activity.data ?? [];
  const mine = (record: Payment | Incoming) => record.type === "payment" && record.payer === member.account.address;
  const done = records.filter(({ state }) => state === "settled" || state === "made_good");

  return (
    <>
      <AccountStrip member={member} />
      <Stats
        items={[
          { label: "Balance (USDC)", value: usdcOf(member.balance) },
          { label: "Received", value: total(done.filter((record) => !mine(record))) },
          { label: "Sent", value: total(done.filter(mine)) },
          { label: "On its way", value: String(records.filter((record) => !isFinal(record)).length) },
        ]}
      />
      <Tour member={member} records={records} loaded={activity.data !== null} />
      <History
        title="Activity"
        note="Every payment has a transaction behind it that anyone can look up."
        activity={activity}
        address={member.account.address}
        empty="Nothing yet. Your payments will show up here, in and out."
      />
    </>
  );
}

function total(records: (Payment | Incoming)[]): string {
  return usdcOf(records.reduce((sum, record) => sum + movedBy(record), 0n));
}

/** The whole product in five moves. Each one ticks itself off. */
function Tour({ member, records, loaded }: { member: Member; records: (Payment | Incoming)[]; loaded: boolean }) {
  const { refresh } = useSession();
  const has = (test: (record: Payment | Incoming) => boolean) => records.some(test);

  const getDollars: Action = async (say) => {
    say("The test faucet is making 100 USDC for you.");
    const { hash } = await member.skyjar.sandbox.usdc();
    await refresh();
    return { ok: true, message: "100 test USDC are in your wallet.", links: [{ label: "Transfer", href: explore.tx(hash) }] };
  };

  const moves = [
    {
      title: "Get 100 test dollars",
      note: "Free, and as often as you like until you hold 1,000. They are worth nothing outside this test.",
      done: (member.balance ?? 0n) > 0n || records.length > 0,
      action: <ActionButton label="Get test dollars" action={getDollars} />,
    },
    {
      title: "Pay a shop on Lightning",
      note: "The shop only takes bitcoin. You pay in dollars, and the receipt proves that it got its money.",
      done: has((record) => record.type === "payment" && record.kind === "lightning" && record.state === "settled"),
      action: <Go href="/send?to=shop&amount=2">Pay the shop</Go>,
    },
    {
      title: "Get paid by a Lightning wallet",
      note: "Someone pays you in bitcoin. You get dollars, a few seconds later.",
      done: has((record) => record.type === "incoming" && record.state === "settled"),
      action: <Go href="/receive">Get paid</Go>,
    },
    {
      title: "Watch a provider do nothing",
      note: "It takes your payment and disappears. The contract gives you your dollars back, and its bond too.",
      done: has((record) => record.type === "payment" && record.drill && record.state === "refunded"),
      action: <Go href="/send?to=shop&amount=2&drill=1">Set it up</Go>,
    },
    {
      title: "Catch a provider that steals",
      note: "It keeps money that was meant for you. Your receipt makes the contract take it from the provider's deposit, with a tenth on top.",
      done: has((record) => record.type === "incoming" && record.state === "made_good"),
      action: <Go href="/receive#cheat">Catch it</Go>,
    },
  ];
  const next = loaded ? moves.findIndex(({ done }) => !done) : -1;

  const steps = moves.map<Step>(({ title, note, done, action }, index) => ({
    title,
    note,
    state: done ? "done" : index === next ? "now" : "later",
    // Every move works on its own, once there are dollars to move.
    action: done ? undefined : index === next || moves[0]!.done ? action : undefined,
  }));

  return (
    <Panel
      title="See it work"
      note="Five minutes, in any order after the first. The last two are why the contract exists."
      aside={loaded && next === -1 ? <Tag tone="ok">All done</Tag> : null}
    >
      <Steps steps={steps} />
    </Panel>
  );
}

function Go({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="btn-ghost w-full py-3">
      {children}
    </Link>
  );
}
