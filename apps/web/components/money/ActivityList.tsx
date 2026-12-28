// SPDX-License-Identifier: Apache-2.0

"use client";

import { useMemo } from "react";
import { useFlows, useMember } from "@/components/flows/FlowsProvider";
import { useMoney } from "@/components/session/MoneyProvider";
import { Brand, hasLogo } from "@/components/ui/Brand";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Empty, Loading } from "@/components/ui/Page";
import { dayOf, timeOf, usdcOf } from "@/lib/format";
import { cameIn, idOf, isMoving, lineOf, movedBy, wordFor, type Transfer } from "@/lib/words";

type Props = {
  /** Which part of the activity to show. It has to stay the same function between renders. */
  keep?: (transfer: Transfer, address: string) => boolean;
  /** How many lines at most. */
  most?: number;
  /** What to show when there are none. */
  empty: React.ReactNode;
};

/** What went out and came in, day by day. Pressing a line opens its receipt. */
export function ActivityList({ keep = everything, most, empty }: Props) {
  const { address } = useMember().account;
  const { activity, problem, refresh } = useMoney();
  const days = useMemo(() => byDay(activity?.filter((transfer) => keep(transfer, address)).slice(0, most) ?? []), [activity, keep, most, address]);

  if (activity === null) {
    if (!problem) return <Loading />;
    return (
      <Empty icon="alert" {...problem}>
        <Button look="soft" size="sm" onClick={() => void refresh()}>
          Try again
        </Button>
      </Empty>
    );
  }
  if (days.length === 0) return empty;
  return (
    <div className="space-y-5">
      {days.map(([day, transfers]) => (
        <section key={day}>
          <h3 className="pb-1 text-[14px] text-ash">{day}</h3>
          <ul>
            {transfers.map((transfer) => (
              <li key={idOf(transfer)} className="animate-appear">
                <Line transfer={transfer} address={address} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const everything = () => true;

function byDay(transfers: Transfer[]): [string, Transfer[]][] {
  const days = new Map<string, Transfer[]>();
  for (const transfer of transfers) {
    const day = dayOf(transfer.createdAt);
    days.set(day, [...(days.get(day) ?? []), transfer]);
  }
  return [...days];
}

const TONES = { ok: "text-ash", neutral: "text-ash", private: "text-ash", info: "text-sky", stop: "text-rose", wait: "text-amber" };

function Line({ transfer, address }: { transfer: Transfer; address: string }) {
  const { open } = useFlows();
  const { title, how, icon, brand } = lineOf(transfer, address);
  const { text, tone, moved = true } = wordFor(transfer);
  const came = cameIn(transfer, address);
  return (
    <button
      type="button"
      onClick={() => open("record", { id: idOf(transfer) })}
      className="-mx-3 flex w-[calc(100%+24px)] items-center gap-4 rounded-field px-3 py-3 text-left transition duration-200 hover:bg-white/[0.05]"
    >
      <span className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-pill ${came && moved ? "bg-mint/[0.13] text-mint" : "bg-white/[0.07] text-smoke"}`}>
        {brand && hasLogo(brand) ? <Brand name={brand} className="h-11 w-11 rounded-pill" /> : <Icon name={icon} />}
        {isMoving(transfer) ? <span aria-hidden className="absolute inset-0 animate-spin rounded-pill border-2 border-transparent border-t-amber" /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-medium">{title}</span>
        <span className="block truncate text-[14px] text-ash">
          {how}, {timeOf(transfer.createdAt)}
        </span>
      </span>
      <span className="shrink-0 text-right tabular-nums">
        <span className={`block text-[16px] font-medium ${!moved ? "text-ash" : came ? "text-mint" : "text-rose"}`}>
          {!moved ? null : came ? "+" : "−"}
          {usdcOf(movedBy(transfer))}
        </span>
        <span className={`block text-[14px] ${TONES[tone]}`}>{text}</span>
      </span>
    </button>
  );
}
