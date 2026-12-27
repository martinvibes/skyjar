// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { useCallback } from "react";
import type { Incoming, Payment } from "@skyjar/sdk";
import { Empty, Explore, Panel, TableScroll, Tag } from "@/components/app/ui";
import type { Member } from "@/components/session/SessionProvider";
import { ago, usdcOf } from "@/lib/format";
import { explore } from "@/lib/skyjar";
import { useLive, type Live } from "@/lib/useLive";
import { movedBy, wordFor } from "@/lib/words";

const REFRESH_MS = 8_000;

export type Activity = (Payment | Incoming)[];

/** Everything someone sent and received, newest first. */
export function useActivity({ skyjar }: Member): Live<Activity> {
  return useLive(useCallback(() => skyjar.activity(), [skyjar]), REFRESH_MS);
}

/** Payments as a table. `keep` picks which of them belong on this screen. */
export function History({
  title,
  note,
  activity,
  address,
  keep = () => true,
  empty,
}: {
  title: string;
  note?: string;
  activity: Live<Activity>;
  address: string;
  keep?: (record: Payment | Incoming) => boolean;
  empty: string;
}) {
  const records = activity.data?.filter(keep) ?? [];
  return (
    <Panel title={title} note={note}>
      {activity.problem && !activity.data ? (
        <Empty>{activity.problem}</Empty>
      ) : activity.data === null ? (
        <span className="skeleton h-16 w-full" />
      ) : records.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <TableScroll>
          <table className="table-data">
            <thead>
              <tr>
                <th>What</th>
                <th className="text-right">USDC</th>
                <th>How it stands</th>
                <th>When</th>
                <th className="text-right">Proof</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <Row key={record.type === "payment" ? record.id : record.hash} record={record} address={address} />
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
    </Panel>
  );
}

function Row({ record, address }: { record: Payment | Incoming; address: string }) {
  const { text, tone, moved = true } = wordFor(record);
  const { title, detail, sign } = describe(record, address);
  const proof = record.endTx ?? (record.type === "payment" ? record.lockTx : null);
  const reference = referenceOf(record);
  return (
    <tr>
      <td>
        <span className="block max-w-[22rem] truncate">{title}</span>
        <span className="mt-1 block max-w-[22rem] truncate text-xs font-normal text-ash">{detail}</span>
      </td>
      <td className="text-right">
        <span className={!moved ? "text-ash" : sign === "+" ? "text-mint" : ""}>
          {moved ? sign : null}
          {usdcOf(movedBy(record))}
        </span>
      </td>
      <td>
        <Tag tone={tone}>{text}</Tag>
      </td>
      <td>
        <span className="text-smoke">{ago(record.createdAt)}</span>
      </td>
      <td>
        <div className="flex justify-end gap-4 text-[13px]">
          {reference ? (
            <Link href={`/verify?q=${reference}`} className="text-sky underline decoration-sky/40 underline-offset-4 transition hover:text-paper">
              Check it
            </Link>
          ) : null}
          {proof ? <Explore href={explore.tx(proof)}>On Stellar</Explore> : null}
        </div>
      </td>
    </tr>
  );
}

/** What to look a payment up by, when the contract has something on it. */
function referenceOf(record: Payment | Incoming): string | null {
  if (record.type === "payment") return record.airtime?.order ?? (record.kind === "lightning" ? record.hash : null);
  return record.preimage !== null || record.drill ? record.hash : null;
}

function describe(record: Payment | Incoming, address: string): { title: string; detail: string; sign: "+" | "−" } {
  if (record.type === "incoming") {
    const direct = record.preimage === null && record.state === "settled";
    const madeGood = record.lock ? "Out of the lock" : "From the provider's deposit";
    const how = record.state === "made_good" ? madeGood : direct ? "From a Skyjar wallet" : "Over Lightning";
    return { title: record.note || "Someone paid you", detail: record.problem ?? how, sign: "+" };
  }
  if (record.payer !== address) return { title: "From a Skyjar wallet", detail: "Straight in USDC", sign: "+" };
  const how = { lightning: "Over Lightning", usdc: "Straight in USDC", airtime: "Airtime, simulated" }[record.kind];
  return { title: record.recipient, detail: record.problem ?? how, sign: "−" };
}
