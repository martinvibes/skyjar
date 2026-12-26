// SPDX-License-Identifier: Apache-2.0

"use client";

import { useCallback, useState } from "react";
import type { OwnPayLink } from "@skyjar/sdk";
import { ActionButton } from "@/components/app/ActionButton";
import { AskForm } from "@/components/app/AskForm";
import { CopyButton } from "@/components/app/CopyId";
import { Empty, Explore, Field, PageHeader, Panel, TableScroll, Tag } from "@/components/app/ui";
import { Members } from "@/components/session/Members";
import type { Member } from "@/components/session/SessionProvider";
import { ago, usdc } from "@/lib/format";
import { hueOf } from "@/lib/places";
import { useLive } from "@/lib/useLive";

const REFRESH_MS = 10_000;

export function LinksScreen() {
  return (
    <div className="space-y-12">
      <PageHeader
        kicker="Money in"
        title="Links"
        hue={hueOf("links")}
        lede="A bill you can send in a chat. Whoever opens it pays from any Lightning wallet, with nothing to install and no account."
      />
      <Members>{(member) => <Desk member={member} />}</Members>
    </div>
  );
}

function Desk({ member: { skyjar } }: { member: Member }) {
  const links = useLive(
    useCallback(() => skyjar.links(), [skyjar]),
    REFRESH_MS,
  );
  const [made, setMade] = useState<OwnPayLink | null>(null);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [once, setOnce] = useState(false);

  async function make() {
    setMade(await skyjar.createLink({ title: title.trim(), usdc: amount.trim() || undefined, once }));
    setTitle("");
    setAmount("");
    await links.reload();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Panel title="Make a link" note="Leave the amount out to let people choose, for tips or donations." className="lg:col-span-5">
        <AskForm label="Make the link" disabled={!title.trim()} ask={make}>
          <Field label="What it is for">
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} placeholder="Logo design" className="field" required />
          </Field>
          <Field label="Amount in USDC (optional)">
            <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="Up to them" className="field" />
          </Field>
          <label className="flex items-center gap-3 text-[15px] text-smoke">
            <input type="checkbox" checked={once} onChange={(event) => setOnce(event.target.checked)} className="h-4 w-4 accent-paper" />
            Close it after one payment
          </label>
        </AskForm>
        {made ? (
          <div className="space-y-3 border-t border-white/10 pt-6">
            <p className="label-data">{made.title} is ready</p>
            <div className="panel-subtle flex items-center justify-between gap-4 px-4 py-3">
              <span className="min-w-0 break-all font-mono text-[13px] text-paper">{made.url}</span>
              <CopyButton text={made.url} />
            </div>
            <p className="text-[13px] text-ash">
              Send it to anyone, or <Explore href={made.url}>open it yourself</Explore>.
            </p>
          </div>
        ) : null}
      </Panel>

      <Panel title="Your links" className="lg:col-span-7">
        {links.problem && !links.data ? (
          <Empty>{links.problem}</Empty>
        ) : links.data === null ? (
          <span className="skeleton h-16 w-full" />
        ) : links.data.length === 0 ? (
          <Empty>No links yet. Make one, and what it brings in is counted here.</Empty>
        ) : (
          <TableScroll>
            <table className="table-data">
              <thead>
                <tr>
                  <th>For</th>
                  <th className="text-right">Asks</th>
                  <th className="text-right">Brought in</th>
                  <th>Status</th>
                  <th className="text-right">Link</th>
                </tr>
              </thead>
              <tbody>
                {links.data.map((link) => (
                  <tr key={link.id}>
                    <td>
                      <a href={link.url} target="_blank" rel="noreferrer" className="block max-w-[14rem] truncate hover:underline">
                        {link.title}
                      </a>
                      <span className="mt-1 block text-xs font-normal text-ash">{ago(link.createdAt)}</span>
                    </td>
                    <td className="text-right">{link.usdc ? usdc(link.usdc) : <span className="text-ash">Any</span>}</td>
                    <td className="text-right">
                      {usdc(link.total)}
                      <span className="mt-1 block text-xs font-normal text-ash">{link.payments === 1 ? "1 payment" : `${link.payments} payments`}</span>
                    </td>
                    <td>{link.open ? <Tag tone="ok">Open</Tag> : <Tag>{link.once && link.payments > 0 ? "Paid" : "Closed"}</Tag>}</td>
                    <td>
                      <div className="flex items-center justify-end gap-4">
                        <CopyButton text={link.url} />
                        {link.open ? (
                          <ActionButton
                            label="Close"
                            title={`Close “${link.title}”`}
                            variant="ghost"
                            action={async () => {
                              await skyjar.closeLink(link.id);
                              await links.reload();
                              return { ok: true, message: "Nobody can pay on it any more." };
                            }}
                          />
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Panel>
    </div>
  );
}
