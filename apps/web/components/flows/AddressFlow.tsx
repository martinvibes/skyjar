// SPDX-License-Identifier: Apache-2.0

"use client";

import { useFlows, useMember } from "@/components/flows/FlowsProvider";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/Copy";
import { Qr } from "@/components/ui/Qr";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";
import { addressCode } from "@/lib/lnurl";

/** Your address, for someone standing next to you. */
export default function AddressFlow() {
  const { lightningAddress } = useMember().account;
  const { open } = useFlows();
  return (
    <>
      <SheetHead title="Receive" />
      <SheetBody className="text-center">
        <Qr marked text={addressCode(lightningAddress)} label={`Lightning address ${lightningAddress}`} />
        <p className="mt-5 break-all text-[18px] font-medium">{lightningAddress}</p>
        <p className="mt-1 text-[15px] leading-[22px] text-pewter">Any amount, as often as people like. They pay in bitcoin, and you get dollars.</p>
        <div className="mt-6 space-y-2.5">
          <CopyButton text={lightningAddress} label="Copy the address" look="solid" className="w-full" />
          <Button look="soft" className="w-full" onClick={() => open("ask")}>
            Ask for an amount
          </Button>
        </div>
      </SheetBody>
    </>
  );
}
