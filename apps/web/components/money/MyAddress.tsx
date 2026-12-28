// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import type { Account } from "@skyjar/sdk";
import { Choice } from "@/components/ui/Choice";
import { CopyButton } from "@/components/ui/Copy";
import { Outside } from "@/components/ui/Page";
import { Qr } from "@/components/ui/Qr";
import { addressCode } from "@/lib/lnurl";
import { SITE } from "@/lib/site";
import { useStatus } from "@/lib/useStatus";
import { whoCanPay } from "@/lib/words";

type Road = "lightning" | "stellar";

const ROADS: ReadonlyArray<{ value: Road; text: string }> = [
  { value: "lightning", text: "Over Lightning" },
  { value: "stellar", text: "On Stellar" },
];

/** Where other people send your money. It is one wallet with two addresses: bitcoin
 *  comes in at one of them and turns into dollars, and dollars at the other. */
export function MyAddress({ account }: { account: Account }) {
  const { data: status } = useStatus();
  const [road, setRoad] = useState<Road>("lightning");
  const { address, lightningAddress } = account;
  const way = {
    lightning: {
      text: lightningAddress,
      code: addressCode(lightningAddress),
      look: "text-[18px] font-medium",
      note: "Any amount, as often as people like. They pay in bitcoin, and you get dollars.",
      limit: whoCanPay(status?.lightningNetwork),
    },
    stellar: {
      text: address,
      code: address,
      look: "font-mono text-[14px] leading-[21px]",
      note: "For USDC that is on Stellar already, from any wallet. It arrives without a fee.",
      limit: (
        <>
          This is Stellar&rsquo;s test network, so send Circle&rsquo;s test USDC and no real money. <Outside href={SITE.faucet}>Circle&rsquo;s faucet</Outside> sends
          you some for free.
        </>
      ),
    },
  }[road];

  return (
    <div className="text-center">
      <Choice label="How the money comes in" options={ROADS} value={road} onChange={setRoad} />
      <div key={road} className="animate-appear pt-6">
        <Qr marked text={way.code} label={`Your address: ${way.text}`} />
        <p className={`mx-auto mt-5 max-w-[340px] break-all ${way.look}`}>{way.text}</p>
        <p className="mx-auto mt-1.5 max-w-[340px] text-[15px] leading-[22px] text-pewter">{way.note}</p>
        <CopyButton text={way.text} label="Copy the address" look="solid" className="mt-6 w-full" />
        <p className="mx-auto mt-4 max-w-[340px] text-[13.5px] leading-5 text-ash">{way.limit}</p>
      </div>
    </div>
  );
}
