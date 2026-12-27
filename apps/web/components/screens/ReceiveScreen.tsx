// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useRef } from "react";
import { Logo } from "@/components/Logo";
import { useFlows, useGate } from "@/components/flows/FlowsProvider";
import { History } from "@/components/money/History";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/Copy";
import { Card, PageHeader, RowButton, Section } from "@/components/ui/Page";
import { Qr } from "@/components/ui/Qr";
import { addressCode } from "@/lib/lnurl";
import { hueOf } from "@/lib/places";
import type { Transfer } from "@/lib/words";

export function ReceiveScreen() {
  const gate = useGate();
  const { open } = useFlows();
  useCheatLink();
  return (
    <div className="space-y-14">
      <PageHeader title="Receive" hue={hueOf("receive")} lede="Anyone with a Lightning wallet can pay you. They send bitcoin, you get dollars, and you do not have to be online." />
      <div className="grid gap-12 lg:grid-cols-12 lg:gap-14">
        <Card className="grid content-center text-center lg:col-span-6">
          <Address />
        </Card>
        <Section title="Or be more exact" className="lg:col-span-6">
          <RowButton icon="in" hue={hueOf("receive")} title="Ask for an amount" note="An invoice for one payment, good for 15 minutes." onClick={() => gate(() => open("ask"))} />
          <RowButton icon="link" hue={hueOf("links")} title="Make a link" note="A bill you can send in a chat." onClick={() => gate(() => open("link"))} />
          <RowButton icon="person" hue={hueOf("wallet")} title="Change your name" note="It is the first half of your address." onClick={() => gate(() => open("rename"))} />
          <RowButton icon="alert" hue={hueOf("cash-out")} title="Catch a provider that steals" note="It keeps a payment that was yours. A receipt makes the contract take it back." onClick={() => gate(() => open("cheat"))} />
        </Section>
      </div>
      <History title="Received" keep={isReceived} empty={{ icon: "in", title: "Nothing received yet", note: "Give someone your address, or ask for an amount and pay it with the test wallet." }} />
    </div>
  );
}

const isReceived = (transfer: Transfer, address: string) => transfer.type === "incoming" || transfer.payer !== address;

function Address() {
  const { member } = useSession();
  const { open } = useFlows();
  if (!member) {
    return (
      <>
        <Logo className="mx-auto h-20 w-20" />
        <p className="mt-4 text-[21px] font-semibold tracking-tight">An address of your own</p>
        <p className="mx-auto mt-2 max-w-[19rem] text-[15.5px] leading-[23px] text-pewter">It works like an email address, for any amount, as often as people like.</p>
        <Button className="mx-auto mt-6" onClick={() => open("signIn")}>
          Sign in to get it
        </Button>
      </>
    );
  }
  const { lightningAddress } = member.account;
  return (
    <>
      <Qr marked text={addressCode(lightningAddress)} label={`Lightning address ${lightningAddress}`} />
      <p className="mt-5 break-all text-[18px] font-medium">{lightningAddress}</p>
      <p className="mt-1 text-[15px] text-pewter">Any amount, as often as people like.</p>
      <CopyButton text={lightningAddress} label="Copy the address" look="solid" className="mx-auto mt-6 w-full max-w-[300px]" />
    </>
  );
}

/** `#cheat` leads straight to the theft. */
function useCheatLink() {
  const { status } = useSession();
  const { open } = useFlows();
  const gate = useGate();
  const followed = useRef(false);
  useEffect(() => {
    if (followed.current || (status !== "in" && status !== "out") || window.location.hash !== "#cheat") return;
    followed.current = true;
    gate(() => open("cheat"));
  }, [status, gate, open]);
}
