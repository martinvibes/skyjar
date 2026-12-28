// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { ActivityList } from "@/components/money/ActivityList";
import { useMoney } from "@/components/session/MoneyProvider";
import { useSession } from "@/components/session/SessionProvider";
import { Empty, Section } from "@/components/ui/Page";
import type { IconName } from "@/components/ui/Icon";
import { place } from "@/lib/places";
import type { Transfer } from "@/lib/words";

type Props = {
  title: string;
  /** Which part of the activity belongs here. It has to stay the same function between renders. */
  keep?: (transfer: Transfer, address: string) => boolean;
  /** Only the latest few. The rest is a press away. */
  most?: number;
  empty: { icon: IconName; title: string; note: string };
  className?: string;
};

/** The activity a screen is about. Without a wallet there is none. */
export function History({ title, keep, most, empty, className }: Props) {
  const { member } = useSession();
  const { activity } = useMoney();
  if (!member) return null;
  const isCut = most !== undefined && (activity?.length ?? 0) > most;
  return (
    <Section title={title} className={className} aside={isCut ? <SeeAll /> : null}>
      <ActivityList keep={keep} most={most} empty={<Empty {...empty} />} />
    </Section>
  );
}

function SeeAll() {
  return (
    <Link href={place("activity").href} className="text-[14.5px] font-medium text-sky underline-offset-4 hover:underline">
      See all
    </Link>
  );
}
