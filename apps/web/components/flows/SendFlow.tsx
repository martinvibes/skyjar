// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { NO_DRAFT, type FlowProps } from "@/components/flows/flows";
import { useFlows } from "@/components/flows/FlowsProvider";
import { SendForm } from "@/components/money/SendForm";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";

export default function SendFlow({ draft }: FlowProps["send"]) {
  const { open } = useFlows();
  const [now, setNow] = useState({ ...NO_DRAFT, ...draft });
  return (
    <>
      <SheetHead title="Send" />
      <SheetBody>
        <SendForm draft={now} onDraft={setNow} back={() => open("send", { draft: now })} />
      </SheetBody>
    </>
  );
}
