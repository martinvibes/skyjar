// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { useMemo } from "react";
import { toStroops, type ProviderRecord, type Status } from "@skyjar/sdk";
import { CopyId } from "@/components/app/CopyId";
import { Bill, Empty, PageHeader, Panel, Rows, Stats, Tag } from "@/components/app/ui";
import { moment, sats, span, usdc, usdcOf } from "@/lib/format";
import { hueOf } from "@/lib/places";
import { DEPLOYMENT, explore, visitor } from "@/lib/skyjar";
import { useLive } from "@/lib/useLive";
import { useStatus } from "@/lib/useStatus";
import { nameOfLightning } from "@/lib/words";

const REFRESH_MS = 30_000;

type OnStellar = { record: ProviderRecord | null; balance: bigint; notice: bigint };

/** What the contract knows about a provider. The provider cannot shade this. */
async function readProvider(address: string): Promise<OnStellar> {
  const { contract } = visitor;
  const [record, balance, notice] = await Promise.all([contract.provider(address), contract.balance(address), contract.noticePeriod()]);
  return { record, balance, notice };
}

export function ProviderScreen() {
  const { data: status, problem } = useStatus();
  const address = status?.provider?.address ?? null;
  const { data: found } = useLive(
    useMemo(() => (address ? () => readProvider(address) : null), [address]),
    REFRESH_MS,
  );
  const record = found?.record ?? null;
  const count = (sats: number | undefined) => (sats === undefined ? "…" : sats.toLocaleString("en-US"));

  return (
    <div className="space-y-12">
      <PageHeader
        kicker="Keeps it honest"
        title="Provider"
        hue={hueOf("provider")}
        lede="Somebody has to hold bitcoin on one side and dollars on the other. That is the provider. You do not have to trust it, because it stands to lose more than it could take."
      />

      {problem && !status ? <Empty>{problem}</Empty> : null}
      {status && !status.provider ? <Empty>The provider is not connected right now, so nothing can be paid over Lightning. Money that is locked stays safe.</Empty> : null}

      <Stats
        items={[
          { label: "Deposit (USDC)", value: usdcOf(record?.deposit ?? null) },
          { label: "Its own USDC", value: usdcOf(found?.balance ?? null) },
          { label: "Can pay (sats)", value: count(status?.provider?.canPaySats) },
          { label: "Can take (sats)", value: count(status?.provider?.canTakeSats) },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <Panel
          title="What it stands to lose"
          note="Your browser reads these from the contract, not from the provider."
          aside={record ? record.leaveAfter ? <Tag tone="stop">Leaving</Tag> : <Tag tone="ok">Staying</Tag> : null}
          className="lg:col-span-7"
        >
          <Rows
            items={[
              {
                title: "Its deposit",
                note: "If it takes a Lightning payment that was meant for you and sends you nothing, the contract pays you out of this, with a tenth on top.",
                aside: <Amount>{usdcOf(record?.deposit ?? null)} USDC</Amount>,
              },
              {
                title: "A bond on every payment",
                note: "It is locked next to your dollars. If the provider misses the deadline, you get your dollars back and this as well.",
                aside: <Amount>{status ? usdc(status.bond) : "…"} USDC</Amount>,
              },
              {
                title: "Notice before it can leave",
                note: record?.leaveAfter
                  ? `It has said it is leaving. The deposit stays until ${moment(record.leaveAfter)}.`
                  : "It cannot take the deposit and run. It has to say so first, on the contract, where everyone can see it.",
                aside: <Amount>{found ? span(Number(found.notice)) : "…"}</Amount>,
              },
              {
                title: "One Lightning node, proved",
                note: "The node signed the provider's Stellar address when it joined. So whatever invoice that node signs, this deposit answers for.",
                aside: record ? <CopyId id={record.nodeId} /> : "…",
              },
            ]}
          />
        </Panel>

        <Panel title="What it charges and allows" note="These are the provider's own terms. You see the price before you sign." className="lg:col-span-5">
          <Terms status={status} />
        </Panel>
      </div>

      <Panel title="Look it up yourself" note="Everything above is public. These are the addresses.">
        <Bill
          rows={[
            { label: "Skyjar contract", value: <CopyId id={DEPLOYMENT.contract} href={explore.contract(DEPLOYMENT.contract)} /> },
            { label: "This provider", value: address ? <CopyId id={address} href={explore.account(address)} /> : "…" },
            { label: "Test USDC", value: <CopyId id={DEPLOYMENT.token} href={explore.contract(DEPLOYMENT.token)} /> },
          ]}
        />
        <p className="max-w-2xl text-[15px] leading-relaxed text-smoke">
          This site uses one provider, and Skyjar runs it. The contract does not care: anyone with a Lightning node can join it, and nobody can
          be kept out.{" "}
          <Link href="/docs/contract" className="text-sky underline decoration-sky/40 underline-offset-4 transition hover:text-paper">
            How to join
          </Link>
        </p>
      </Panel>
    </div>
  );
}

function Terms({ status }: { status: Status | null }) {
  if (!status) return <span className="skeleton h-40 w-full" />;
  const { feeBps, maxPayment, deadlineSeconds, msatPerUsdc, lightningNetwork } = status;
  return (
    <Bill
      rows={[
        { label: "Fee", value: `${feeBps / 100}%` },
        { label: "One USDC is", value: msatPerUsdc ? `${sats(Math.round(msatPerUsdc))} sats` : "Not known right now" },
        { label: "Largest payment", value: `${usdcOf(toStroops(maxPayment))} USDC` },
        { label: "Time it has to pay", value: span(deadlineSeconds) },
        { label: "Lightning network", value: lightningNetwork ? nameOfLightning(lightningNetwork) : "Not connected right now" },
      ]}
    />
  );
}

function Amount({ children }: { children: React.ReactNode }) {
  return <span className="text-lg font-medium tabular-nums text-paper">{children}</span>;
}
