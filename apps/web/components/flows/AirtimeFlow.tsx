// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import type { FlowProps } from "@/components/flows/flows";
import { useFlows } from "@/components/flows/FlowsProvider";
import { AirtimeForm, type TopUp } from "@/components/money/AirtimeForm";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";

export default function AirtimeFlow({ phone = "" }: FlowProps["airtime"]) {
  const { open } = useFlows();
  const [topUp, setTopUp] = useState<TopUp>({ phone, ngn: "500" });
  return (
    <>
      <SheetHead title="Airtime" />
      <SheetBody>
        <AirtimeForm topUp={topUp} onTopUp={setTopUp} back={() => open("airtime", { phone: topUp.phone })} />
      </SheetBody>
    </>
  );
}
