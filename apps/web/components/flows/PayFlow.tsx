// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { isFinal, toStroops, type Payment } from "@skyjar/sdk";
import type { FlowProps } from "@/components/flows/flows";
import { useFlows, useMember } from "@/components/flows/FlowsProvider";
import { TransferView } from "@/components/money/TransferView";
import { useMoney, useOnScreen } from "@/components/session/MoneyProvider";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Operator } from "@/components/ui/Operator";
import { Facts, type Fact } from "@/components/ui/Page";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";
import { explain, type Trouble } from "@/lib/explain";
import { moment, naira, sats, took, usdc, usdcOf, whoIs } from "@/lib/format";
import { useGone } from "@/lib/useGone";
import { hasEnded, storyOfPayment } from "@/lib/words";

/** One payment, from its price to its receipt. */
export default function PayFlow({ offer, back }: FlowProps["pay"]) {
  const { skyjar, identity } = useMember();
  const { refresh } = useMoney();
  const { close } = useFlows();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [ms, setMs] = useState<number | null>(null);
  const gone = useGone();
  const over = payment !== null && hasEnded(payment);
  useOnScreen(payment?.id ?? null, over);

  async function pay() {
    const pressed = Date.now();
    const show = (latest: Payment) => {
      setPayment(latest);
      if (hasEnded(latest)) setMs((before) => before ?? Date.now() - pressed);
      void refresh();
    };
    setTrouble(null);
    setPayment(offer.payment);
    let signed: Payment;
    try {
      signed = await skyjar.confirm(offer);
    } catch (error) {
      setPayment(null);
      setTrouble(explain(error, "Nothing was paid"));
      return;
    }
    show(signed);
    try {
      await skyjar.follow(signed, show, (latest) => gone.current || isFinal(latest));
    } catch (error) {
      setTrouble({ ...explain(error), title: "This window lost sight of it" });
    }
  }

  if (!payment) return <Price payment={offer.payment} trouble={trouble} back={back} onPay={() => void pay()} />;

  // How long a wallet's owner took to say yes says nothing about the payment.
  const timed = ms !== null && payment.state !== "failed" && !payment.drill && identity.via !== "wallet";
  return (
    <TransferView transfer={payment} story={storyOfPayment(payment)} facts={timed ? [{ label: "Took", value: took(ms) }] : []}>
      {trouble ? <Alert {...trouble} /> : null}
      <Button look={over ? "solid" : "quiet"} className="w-full" onClick={close}>
        {over ? "Done" : "Go on in the background"}
      </Button>
    </TransferView>
  );
}

function Price({ payment, trouble, back, onPay }: { payment: Payment; trouble: Trouble | null; back?: () => void; onPay: () => void }) {
  const { balance, getTestDollars } = useMoney();
  const { recipient, amount, kind, airtime, drill } = payment;
  const short = balance !== null && balance < toStroops(amount);
  return (
    <>
      <SheetHead title={airtime ? `Top up ${airtime.phone}` : `Pay ${whoIs(recipient)}`} onBack={back} />
      <SheetBody>
        <p className="pb-6 pt-2 text-center text-[50px] font-medium leading-[56px] tracking-[-0.03em] tabular-nums">
          {usdc(amount)} <span className="text-[20px] tracking-normal text-ash">USDC</span>
        </p>
        <Facts boxed rows={rowsOf(payment)} />
        <div className="flex items-start gap-3 px-1 pb-5 pt-5 text-[14.5px] leading-[22px] text-pewter">
          <Icon name="shield" className="mt-px h-5 w-5 text-mint" />
          {promiseOf(payment)}
        </div>
        <div className="space-y-2.5">
          {trouble ? <Alert {...trouble} /> : null}
          {short ? (
            <Alert title="Not enough dollars" note={`You have ${usdcOf(balance)} USDC, and this takes ${usdc(amount)}.`}>
              <Button look="soft" size="sm" onClick={getTestDollars}>
                Get 100 test dollars
              </Button>
            </Alert>
          ) : null}
          <Button className="w-full" disabled={short} onClick={onPay}>
            {drill ? "Lock" : kind === "usdc" ? "Send" : "Pay"} {usdc(amount)} USDC
          </Button>
        </div>
      </SheetBody>
    </>
  );
}

function rowsOf({ kind, recipient, amount, fee, msat, airtime }: Payment): Fact[] {
  const who = airtime
    ? [
        { label: "Operator", value: <Operator name={airtime.operator} /> },
        { label: "It gets", value: `${naira(airtime.ngn)} of airtime` },
      ]
    : [{ label: `${whoIs(recipient)} gets`, value: kind === "usdc" ? `${usdc(amount)} USDC` : `${sats(msat ?? 0)} sats` }];
  return [
    ...who,
    { label: "Fee", value: kind === "usdc" ? "None" : `${usdc(fee)} USDC, included` },
  ];
}

/** What stands between your money and whoever carries it. */
function promiseOf({ kind, bond, drill, airtime, deadline }: Payment): string {
  if (kind === "usdc") return "It goes straight to them on Stellar. Nobody stands in between.";
  if (drill) return `A contract holds your dollars. The provider will do nothing, and in about 75 seconds you get them back with ${usdc(bond)} USDC of its own money.`;
  if (airtime) return "A contract holds your dollars, not Skyjar. If the top-up fails, all of it comes back to you.";
  return `A contract holds your dollars, not Skyjar. No receipt by ${moment(deadline)}, and you get them back with ${usdc(bond)} USDC of the provider's money.`;
}
