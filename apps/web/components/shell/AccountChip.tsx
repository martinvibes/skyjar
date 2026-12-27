// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { useFlows } from "@/components/flows/FlowsProvider";
import { useMoney } from "@/components/session/MoneyProvider";
import { useSession } from "@/components/session/SessionProvider";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { YOU } from "@/lib/places";
import { usdcOf } from "@/lib/format";

/** Whose wallet this is and what is in it, or the way in. */
export function AccountChip({ small = false }: { small?: boolean }) {
  const { status, member } = useSession();
  const { balance } = useMoney();
  const { open } = useFlows();

  if (status === "starting") return <span aria-busy="true" className={`skeleton rounded-pill ${small ? "!h-9 !w-24" : "!h-[52px] !w-full"}`} />;
  if (!member) {
    return (
      <Button size={small ? "sm" : "md"} className={small ? "" : "w-full"} busy={status === "entering"} onClick={() => open("signIn")}>
        Sign in
      </Button>
    );
  }

  const { name, address } = member.account;
  if (small) {
    return (
      <Link href={YOU.href} aria-label="Your account" className="flex items-center gap-2.5 rounded-pill bg-white/[0.07] py-1 pl-3.5 pr-1 text-[14.5px] font-medium tabular-nums transition active:scale-[0.97]">
        {balance === null ? <Counting /> : usdcOf(balance)}
        <Avatar address={address} name={name} className="h-7 w-7 text-[12px]" />
      </Link>
    );
  }
  return (
    <Link href={YOU.href} className="flex items-center gap-3 rounded-field p-2.5 transition duration-200 hover:bg-white/[0.06]">
      <Avatar address={address} name={name} />
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-medium leading-5">{name}</span>
        <span className="block text-[13.5px] leading-5 tabular-nums text-ash">{balance === null ? <Counting /> : `${usdcOf(balance)} USDC`}</span>
      </span>
    </Link>
  );
}

/** Where the balance goes, until it is known. */
const Counting = () => <span aria-hidden className="skeleton !h-3 !w-12 rounded-pill" />;
