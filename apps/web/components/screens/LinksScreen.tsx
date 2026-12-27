// SPDX-License-Identifier: Apache-2.0

"use client";

import { useMemo } from "react";
import type { OwnPayLink } from "@skyjar/sdk";
import { Tag } from "@/components/Tag";
import { useFlows, useGate } from "@/components/flows/FlowsProvider";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Empty, Loading, PageHeader, RowButton } from "@/components/ui/Page";
import { ago, usdc } from "@/lib/format";
import { hueOf } from "@/lib/places";
import { useLive, type Live } from "@/lib/useLive";

const REFRESH_MS = 8_000;

export function LinksScreen() {
  const { member } = useSession();
  const { open } = useFlows();
  const gate = useGate();
  const skyjar = member?.skyjar;
  const links = useLive(
    useMemo(() => (skyjar ? () => skyjar.links() : null), [skyjar]),
    REFRESH_MS,
  );
  const make = () => gate(() => open("link", { onChange: () => void links.reload() }));

  return (
    <div className="space-y-12">
      <PageHeader title="Links" hue={hueOf("links")} lede="A bill you can send in a chat. Whoever opens it pays from any Lightning wallet, with no account and nothing to install.">
        <Button onClick={make}>
          <Icon name="plus" />
          New link
        </Button>
      </PageHeader>
      {member ? (
        <List links={links} />
      ) : (
        <Empty icon="link" title="Your links will be here" note="Each one keeps count of what it brings in." />
      )}
    </div>
  );
}

function List({ links: { data, problem, reload } }: { links: Live<OwnPayLink[]> }) {
  const { open } = useFlows();
  if (data === null) {
    if (!problem) return <Loading />;
    return (
      <Empty icon="alert" title="Your links could not be loaded" note={problem}>
        <Button look="soft" size="sm" onClick={() => void reload()}>
          Try again
        </Button>
      </Empty>
    );
  }
  if (data.length === 0) return <Empty icon="link" title="No links yet" note="Make one for a job, a table or a cause. It keeps count of what it brings in." />;
  return (
    <ul>
      {data.map((link) => (
        <li key={link.id} className="animate-appear">
          <RowButton
            icon={link.open ? "link" : "check"}
            hue={link.open ? hueOf("links") : undefined}
            title={link.title}
            note={`${link.usdc ? `${usdc(link.usdc)} USDC` : "Any amount"}, made ${ago(link.createdAt)}`}
            aside={<Takings link={link} />}
            onClick={() => open("link", { link, onChange: () => void reload() })}
          />
        </li>
      ))}
    </ul>
  );
}

function Takings({ link }: { link: OwnPayLink }) {
  if (!link.open && link.payments === 0) return <Tag>Closed</Tag>;
  return (
    <span className="shrink-0 text-right tabular-nums">
      <span className={`block text-[16px] font-medium ${link.payments > 0 ? "text-mint" : "text-ash"}`}>{usdc(link.total)}</span>
      <span className="block text-[14px] text-ash">{link.payments === 0 ? "Not paid yet" : link.payments === 1 ? "1 payment" : `${link.payments} payments`}</span>
    </span>
  );
}
