// SPDX-License-Identifier: Apache-2.0

"use client";

import { CopyButton } from "@/components/app/CopyId";
import { Tag } from "@/components/app/ui";
import { useSession, type Member } from "@/components/session/SessionProvider";
import { shortAddress } from "@/lib/format";
import { explore } from "@/lib/skyjar";

const SIGNS_WITH = { privy: "Privy wallet", browser: "Key in this browser" };

/** Whose wallet this is, where to pay it, and what signs for it. */
export function AccountStrip({ member: { account, identity } }: { member: Member }) {
  const { leave } = useSession();
  return (
    <div className="panel-subtle flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
      <span className="flex min-w-0 items-center gap-3">
        <span className="label-data shrink-0">Pay me at</span>
        <span className="min-w-0 break-all font-mono text-[13px] text-paper">{account.lightningAddress}</span>
        <CopyButton text={account.lightningAddress} />
      </span>
      <span className="flex min-w-0 items-center gap-3">
        <span className="label-data">Account</span>
        <a
          href={explore.account(account.address)}
          target="_blank"
          rel="noreferrer"
          className="font-mono text-[13px] text-paper underline decoration-white/30 underline-offset-4 hover:decoration-paper"
        >
          {shortAddress(account.address)}
        </a>
        <CopyButton text={account.address} />
      </span>
      <span className="flex items-center gap-3">
        <span className="label-data">Signs with</span>
        <Tag tone="private">{identity.via === "wallet" ? identity.keeper : SIGNS_WITH[identity.via]}</Tag>
      </span>
      <button type="button" className="btn-ghost ml-auto" onClick={() => void leave()}>
        Sign out
      </button>
    </div>
  );
}
