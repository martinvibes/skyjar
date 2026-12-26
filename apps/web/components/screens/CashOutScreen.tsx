// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { Steps } from "@/components/app/Steps";
import { Empty, PageHeader, Panel, TableScroll, Tag } from "@/components/app/ui";
import { hueOf } from "@/lib/places";
import { visitor } from "@/lib/skyjar";
import { useLive } from "@/lib/useLive";

const load = () => visitor.cashOut();

export function CashOutScreen() {
  const { data, problem } = useLive(load, 300_000);
  return (
    <div className="space-y-12">
      <PageHeader
        kicker="In the works"
        title="Cash out"
        hue={hueOf("cash-out")}
        lede="Dollars from your Skyjar wallet, as naira, shillings or cedis in your bank or mobile money. The plan is to run it on Paycrest, a network that already pays out in these places. It does not work yet."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <Panel title="Where it will pay out" note="The places Paycrest already reaches." aside={<Tag tone="wait">In the works</Tag>} className="lg:col-span-7">
          {data ? (
            <TableScroll>
              <table className="table-data">
                <thead>
                  <tr>
                    <th>Country</th>
                    <th>Money</th>
                    <th>How it arrives</th>
                  </tr>
                </thead>
                <tbody>
                  {data.corridors.map(({ currency, country, methods }) => (
                    <tr key={currency}>
                      <td>{country}</td>
                      <td>
                        <span className="text-smoke">{currency}</span>
                      </td>
                      <td>
                        <span className="text-smoke">{methods.join(", ")}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          ) : problem ? (
            <Empty>{problem}</Empty>
          ) : (
            <span className="skeleton h-64 w-full" />
          )}
        </Panel>

        <Panel
          title="How it will work"
          note="Paycrest does not take USDC on Stellar yet. A Skyjar provider can close that gap."
          className="lg:col-span-5"
        >
          <Steps
            narrow
            steps={[
              { title: "You say how much, and where to", note: "The price shows what arrives in your own money." },
              { title: "The contract holds your dollars", note: "With a bond from the provider next to them." },
              {
                title: "The provider pays you through Paycrest",
                note: "It spends dollars it already has on a network Paycrest works with, and Paycrest sends the local money.",
              },
              { title: "The provider is paid", note: "Or you get your dollars back, if the payout fails or the provider goes quiet." },
            ]}
          />
        </Panel>
      </div>

      <Panel title="Until then" note="Nothing on this page moves money. These do, today.">
        <div className="flex flex-wrap gap-3">
          <Link href="/send" className="btn-ghost">
            Send to any Lightning wallet
          </Link>
          <Link href="/airtime" className="btn-ghost">
            Top up a phone
          </Link>
        </div>
      </Panel>
    </div>
  );
}
