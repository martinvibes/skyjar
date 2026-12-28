// SPDX-License-Identifier: Apache-2.0

"use client";

import type { CashOut } from "@skyjar/sdk";
import { Tag } from "@/components/Tag";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Flag } from "@/components/ui/Money";
import { Empty, Loading, PageHeader, Section } from "@/components/ui/Page";
import { PayoutLogo } from "@/components/ui/Payout";
import { hueOf } from "@/lib/places";
import { visitor } from "@/lib/skyjar";
import { useLive } from "@/lib/useLive";

const load = () => visitor.cashOut();

const PLAN = [
  { title: "You say how much, and where to", note: "The price shows what arrives, in your own money." },
  { title: "A contract holds your dollars", note: "With a bond from the provider next to them." },
  { title: "The provider pays you through Paycrest", note: "Paycrest does not take USDC on Stellar yet, so the provider spends dollars it has on a network Paycrest does take." },
  { title: "The provider is paid", note: "Or you get your dollars back, if the payout fails." },
];

/** One country, and who could hand out the money there. */
function Corridor({ currency, country, methods, places, reach }: CashOut["corridors"][number]) {
  const others = reach - places.length;
  return (
    <li className="flex animate-appear flex-wrap items-center gap-x-4 gap-y-3 py-4">
      <Flag currency={currency} />
      <span className="min-w-[8rem] flex-1">
        <span className="block text-[16px] font-medium">{country}</span>
        <span className="block text-[14px] leading-[20px] text-ash">
          {currency}, {methods.join(" or ").toLowerCase()}
        </span>
      </span>
      <span className="flex w-full flex-wrap items-center gap-1.5 pl-[60px] sm:w-auto sm:pl-0">
        {places.map((name) => (
          <PayoutLogo key={name} name={name} className="h-7 w-7 rounded-[8px]" />
        ))}
        {others > 0 ? <span className="ml-1 text-[14px] tabular-nums text-ash">+{others}</span> : null}
      </span>
    </li>
  );
}

export function CashOutScreen() {
  const { data, problem, reload } = useLive(load, 300_000);
  return (
    <div className="space-y-14">
      <PageHeader title="Cash out" hue={hueOf("cash-out")} lede="Your dollars as naira, shillings or cedis, in a bank account or on a phone. We are building it on Paycrest. It does not work yet.">
        <Tag tone="wait">In the works</Tag>
      </PageHeader>
      <div className="grid gap-14 lg:grid-cols-12">
        <Section title="Where it will pay out" note="The places Paycrest already reaches." className="lg:col-span-7">
          {data ? (
            <ul className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
              {data.corridors.map((corridor) => (
                <Corridor key={corridor.currency} {...corridor} />
              ))}
            </ul>
          ) : problem ? (
            <Empty icon="alert" title="The list could not be loaded" note={problem}>
              <Button look="soft" size="sm" onClick={() => void reload()}>
                Try again
              </Button>
            </Empty>
          ) : (
            <Loading rows={5} />
          )}
        </Section>
        <Section title="How it will work" className="lg:col-span-5">
          <ol className="space-y-6 pt-3">
            {PLAN.map(({ title, note }, index) => (
              <li key={title} className="flex gap-4">
                <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-pill bg-white/[0.08] text-[14px] font-medium tabular-nums text-smoke">
                  {index + 1}
                </span>
                <span>
                  <span className="block text-[16px] font-medium leading-7">{title}</span>
                  <span className="mt-0.5 block text-[14.5px] leading-[22px] text-ash">{note}</span>
                </span>
              </li>
            ))}
          </ol>
          <ButtonLink look="soft" size="sm" href="/airtime" className="mt-8">
            Until then, top up a phone
          </ButtonLink>
        </Section>
      </div>
    </div>
  );
}
