// SPDX-License-Identifier: Apache-2.0

"use client";

import { useMemo } from "react";
import { toStroops, type ProviderRecord, type Status } from "@skyjar/sdk";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { CopyId } from "@/components/ui/Copy";
import { Facts, Loading, Outside, PageHeader, Section } from "@/components/ui/Page";
import { moment, sats, shortAddress, span, usdc, usdcOf } from "@/lib/format";
import { hueOf } from "@/lib/places";
import { DEPLOYMENT, explore, visitor } from "@/lib/skyjar";
import { useLive } from "@/lib/useLive";
import { useStatus } from "@/lib/useStatus";
import { nameOfLightning } from "@/lib/words";

const REFRESH_MS = 30_000;

type OnStellar = { record: ProviderRecord | null; notice: bigint };

/** What the contract knows about a provider. The provider cannot shade this. */
async function readProvider(address: string): Promise<OnStellar> {
  const { contract } = visitor;
  const [record, notice] = await Promise.all([contract.provider(address), contract.noticePeriod()]);
  return { record, notice };
}

export function ProviderScreen() {
  const { data: status, problem } = useStatus();
  const address = status ? (status.provider?.address ?? null) : null;
  const { data: found } = useLive(
    useMemo(() => (address ? () => readProvider(address) : null), [address]),
    REFRESH_MS,
  );

  return (
    <div className="space-y-14">
      <PageHeader
        title="Provider"
        hue={hueOf("provider")}
        lede="Somebody has to hold bitcoin on one side and dollars on the other. You do not have to trust them, because they stand to lose more than they could take."
      />
      {problem && !status ? <Alert title="The provider could not be reached" note={problem} /> : null}
      {status && !status.provider ? (
        <Alert title="The provider is away" note="Nothing can be paid over Lightning until it is back. Money that is locked in the contract stays safe." />
      ) : null}
      <div className="grid gap-14 lg:grid-cols-12">
        <Section title="What it stands to lose" note="Your browser reads this from the contract, and not from the provider." className="lg:col-span-7">
          {found?.record ? <Stakes record={found.record} notice={found.notice} bond={status?.bond ?? null} /> : <Loading rows={4} />}
        </Section>
        <Section title="What it charges" note="You see the price before you sign." className="lg:col-span-5">
          {status ? <Terms status={status} /> : <Loading rows={5} />}
        </Section>
      </div>
      <Section title="Look it up yourself" note="This site uses one provider, and Skyjar runs it. The contract does not mind who it is: anyone with a Lightning node can join, and nobody can be kept out.">
        <Facts
          rows={[
            { label: "Skyjar contract", value: <Outside href={explore.contract(DEPLOYMENT.contract)}>{shortAddress(DEPLOYMENT.contract)}</Outside> },
            { label: "This provider", value: address ? <Outside href={explore.account(address)}>{shortAddress(address)}</Outside> : "…" },
            { label: "Test USDC", value: <Outside href={explore.contract(DEPLOYMENT.token)}>{shortAddress(DEPLOYMENT.token)}</Outside> },
          ]}
        />
        <ButtonLink look="soft" size="sm" href="/docs/contract" className="mt-6">
          How to join
        </ButtonLink>
      </Section>
    </div>
  );
}

function Stakes({ record, notice, bond }: { record: ProviderRecord; notice: bigint; bond: string | null }) {
  return (
    <Facts
      rows={[
        {
          label: "Its deposit",
          value: `${usdcOf(record.deposit)} USDC`,
          note: "If it keeps a payment that was meant for you, the contract pays you out of this, with a tenth on top. Everyone it owes shares it.",
        },
        {
          label: "A bond on every payment",
          value: bond ? `${usdc(bond)} USDC` : "…",
          note: "It is locked next to your dollars. If the provider is late, you get your dollars back and this as well.",
        },
        {
          label: "Notice before it can leave",
          value: span(Number(notice)),
          note: record.leaveAfter
            ? `It has said it is leaving. The deposit stays until ${moment(record.leaveAfter)}.`
            : "To take the deposit out, it has to say so first, on the contract, where everyone can see it.",
        },
        {
          label: "One Lightning node",
          value: <CopyId id={record.nodeId} what="the node's id" />,
          note: "The node signed the provider's Stellar address when it joined, so this deposit answers for every invoice that node signs.",
        },
      ]}
    />
  );
}

function Terms({ status }: { status: Status }) {
  const { feeBps, maxPayment, deadlineSeconds, msatPerUsdc, lightningNetwork, provider } = status;
  const count = (sats: number | undefined) => (sats === undefined ? "None right now" : `${sats.toLocaleString("en-US")} sats`);
  return (
    <Facts
      rows={[
        { label: "Fee", value: `${feeBps / 100}%` },
        { label: "One dollar is", value: msatPerUsdc ? `${sats(Math.round(msatPerUsdc))} sats` : "Not known right now" },
        { label: "Largest payment", value: `${usdcOf(toStroops(maxPayment))} USDC` },
        { label: "Time it has to pay", value: span(deadlineSeconds) },
        { label: "Can send", value: count(provider?.canPaySats) },
        { label: "Can take", value: count(provider?.canTakeSats) },
        { label: "Lightning", value: lightningNetwork ? nameOfLightning(lightningNetwork) : "Not connected" },
      ]}
    />
  );
}
