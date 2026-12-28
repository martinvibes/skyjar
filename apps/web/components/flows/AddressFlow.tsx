// SPDX-License-Identifier: Apache-2.0

"use client";

import { useFlows, useMember } from "@/components/flows/FlowsProvider";
import { MyAddress } from "@/components/money/MyAddress";
import { Button } from "@/components/ui/Button";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";

/** Your address, for someone standing next to you. */
export default function AddressFlow() {
  const { account } = useMember();
  const { open } = useFlows();
  return (
    <>
      <SheetHead title="Receive" />
      <SheetBody>
        <MyAddress account={account} />
        <Button look="quiet" className="mt-3 w-full" onClick={() => open("ask")}>
          Ask for an amount
        </Button>
      </SheetBody>
    </>
  );
}
