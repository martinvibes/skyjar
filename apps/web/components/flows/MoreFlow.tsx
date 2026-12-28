// SPDX-License-Identifier: Apache-2.0

"use client";

import { useFlows } from "@/components/flows/FlowsProvider";
import { RowButton, RowLink } from "@/components/ui/Page";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";
import { place } from "@/lib/places";

const REST = [
  { ...place("links"), note: "A bill you can send in a chat" },
  { ...place("airtime"), note: "Top up a phone" },
  { ...place("cash-out"), note: "To a bank or mobile money, soon" },
  { ...place("provider"), note: "Who carries the payments, and what it stands to lose" },
  { ...place("verify"), note: "Ask the contract yourself" },
];

/** The screens that do not fit along the bottom of a phone. */
export default function MoreFlow() {
  const { open, close } = useFlows();
  return (
    <>
      <SheetHead title="More" />
      <SheetBody>
        {REST.map(({ id, href, name, icon, hue, note }) => (
          <RowLink key={id} href={href} icon={icon} hue={hue} title={name} note={note} onClick={close} />
        ))}
        <RowButton icon="info" title="Test network" note="What is real here, and what is not" onClick={() => open("network")} />
      </SheetBody>
    </>
  );
}
