// SPDX-License-Identifier: Apache-2.0

"use client";

import { ActivityList } from "@/components/money/ActivityList";
import { useSession } from "@/components/session/SessionProvider";
import { Empty, Section } from "@/components/ui/Page";
import type { IconName } from "@/components/ui/Icon";
import type { Transfer } from "@/lib/words";

type Props = {
  title: string;
  /** Which part of the activity belongs here. It has to stay the same function between renders. */
  keep?: (transfer: Transfer, address: string) => boolean;
  empty: { icon: IconName; title: string; note: string };
  className?: string;
};

/** The activity a screen is about. Without a wallet there is none. */
export function History({ title, keep, empty, className }: Props) {
  const { member } = useSession();
  if (!member) return null;
  return (
    <Section title={title} className={className}>
      <ActivityList keep={keep} empty={<Empty {...empty} />} />
    </Section>
  );
}
