// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { useFlows } from "@/components/flows/FlowsProvider";
import { ActivityList } from "@/components/money/ActivityList";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/Button";
import { Choice } from "@/components/ui/Choice";
import { Empty, PageHeader } from "@/components/ui/Page";
import { hueOf } from "@/lib/places";
import { cameIn, wentOut } from "@/lib/words";

const EVERYTHING = { keep: undefined, title: "Nothing here yet", note: "Whatever comes in and goes out shows up here, and each line opens its receipt." };
const IN = { keep: cameIn, title: "Nothing came in yet", note: "Give someone your Lightning address, or send USDC to your Stellar address." };
const OUT = { keep: wentOut, title: "Nothing went out yet", note: "Your payments and top-ups show up here." };

const VIEWS = { all: EVERYTHING, in: IN, out: OUT };
const OPTIONS = [
  { value: "all", text: "All" },
  { value: "in", text: "Money in" },
  { value: "out", text: "Money out" },
] as const;

/** Every transaction of a wallet, in one list. */
export function ActivityScreen() {
  const { member } = useSession();
  const { open } = useFlows();
  const [view, setView] = useState<keyof typeof VIEWS>("all");
  const { keep, title, note } = VIEWS[view];
  return (
    <div className="space-y-10">
      <PageHeader title="Activity" hue={hueOf("activity")} lede="Everything that came in and went out. Each line opens its receipt.">
        {member ? (
          <div className="w-full shrink-0 sm:w-[340px]">
            <Choice label="Which activity" options={OPTIONS} value={view} onChange={setView} />
          </div>
        ) : null}
      </PageHeader>
      {member ? (
        <ActivityList keep={keep} empty={<Empty icon="activity" title={title} note={note} />} />
      ) : (
        <Empty icon="activity" title="Your activity will be here" note="Payments, top-ups and deposits, each with its receipt.">
          <Button size="sm" onClick={() => open("signIn")}>
            Sign in
          </Button>
        </Empty>
      )}
    </div>
  );
}
