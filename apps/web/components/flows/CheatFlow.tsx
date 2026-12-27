// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { calls, type Incoming } from "@skyjar/sdk";
import { Flight, type Pose } from "@/components/flows/Flight";
import { useFlows, useMember } from "@/components/flows/FlowsProvider";
import { useMoney, useOnScreen } from "@/components/session/MoneyProvider";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { CopyId } from "@/components/ui/Copy";
import { Facts, Outside } from "@/components/ui/Page";
import { SheetBody, SheetTitle } from "@/components/ui/Sheet";
import { sendFromAnyone } from "@/lib/check";
import { explain, type Trouble } from "@/lib/explain";
import { usdcOf } from "@/lib/format";
import { DEPLOYMENT, explore } from "@/lib/skyjar";
import { movedBy } from "@/lib/words";

const ASK_USDC = "3";

type At = "ready" | "paying" | "stolen" | "claiming" | "paid";

const POSES: Record<At, Pose> = {
  ready: { night: "empty", dawn: "empty" },
  paying: { night: "empty", dawn: "filling" },
  stolen: { night: "empty", dawn: "full", end: "failed" },
  claiming: { night: "filling", dawn: "full" },
  paid: { night: "full", dawn: "full", end: "done" },
};

const WORDS: Record<At, { title: string; note: string }> = {
  ready: {
    title: "Catch a provider that steals",
    note: `Someone pays you ${ASK_USDC} USDC over Lightning, and the provider is told to keep it. Then you make the contract take it back.`,
  },
  paying: { title: "Someone is paying you", note: "The test wallet sends the bitcoin. It gets a receipt for it." },
  stolen: { title: "Stolen", note: "The provider has the bitcoin, and you have nothing. But whoever paid has this receipt, and the provider signed the invoice it belongs to." },
  claiming: { title: "Showing it to the contract", note: "Your browser goes straight to Stellar. Skyjar's server is not asked." },
  paid: { title: "", note: "Everything you were owed and a tenth on top, out of the provider's deposit. Stealing costs more than it brings in." },
};

/** Has the provider steal a payment, then makes the contract take it back. */
export default function CheatFlow() {
  const { skyjar, open } = useMember();
  const { refresh } = useMoney();
  const { close } = useFlows();
  const [at, setAt] = useState<At>("ready");
  const [asked, setAsked] = useState<Incoming | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [claimTx, setClaimTx] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  useOnScreen(asked?.hash ?? null, at === "paid");

  /** Goes on to `next`, or back to where it was and says why. */
  async function attempt(during: At, back: At, failed: string, work: () => Promise<At>) {
    setTrouble(null);
    setAt(during);
    try {
      setAt(await work());
    } catch (error) {
      setTrouble(explain(error, failed));
      setAt(back);
    }
    setSaid(null);
    void refresh();
  }

  const start = () =>
    attempt("paying", "ready", "Nobody could pay", async () => {
      await open();
      const asked = await skyjar.receive({ usdc: ASK_USDC, note: "Never delivered", drill: true });
      setAsked(asked);
      const { preimage, reason } = await skyjar.sandbox.pay(asked);
      if (!preimage) throw new Error(reason ?? "The test wallet did not pay. Try again.");
      setReceipt(preimage);
      return "stolen";
    });

  const claim = () =>
    attempt("claiming", "stolen", "The contract did not pay yet", async () => {
      if (!asked || !receipt) throw new Error("There is no receipt yet.");
      setClaimTx(await sendFromAnyone(calls.claimUnpaid(DEPLOYMENT, asked.invoice, receipt, asked.terms), setSaid));
      return "paid";
    });

  const { title, note } = WORDS[at];
  const owed = asked ? usdcOf(movedBy({ ...asked, state: "made_good" })) : "";
  return (
    <>
      <Flight pose={POSES[at]} />
      <SheetBody className="text-center">
        <div key={at} aria-live="polite" className="animate-appear">
          <SheetTitle className="text-[26px] leading-[34px]">{at === "paid" ? `You got ${owed} USDC` : title}</SheetTitle>
          <p className="mx-auto mt-1.5 max-w-[350px] text-[15.5px] leading-[23px] text-pewter">{note}</p>
          {said ? <p className="mt-3 text-[14px] text-ash">{said}</p> : null}
        </div>
        {receipt ? (
          <div className="mt-6">
            <Facts
              boxed
              rows={[
                { label: "Receipt", value: <CopyId id={receipt} what="the receipt" /> },
                ...(claimTx ? [{ label: "Paid out", value: <Outside href={explore.tx(claimTx)}>On Stellar</Outside> }] : []),
              ]}
            />
          </div>
        ) : null}
        <div className="mt-6 space-y-2.5">
          {trouble ? <Alert {...trouble} /> : null}
          {at === "paid" ? (
            <Button className="w-full" onClick={close}>
              Done
            </Button>
          ) : at === "stolen" || at === "claiming" ? (
            <Button className="w-full" busy={at === "claiming"} onClick={() => void claim()}>
              Make it pay
            </Button>
          ) : (
            <Button className="w-full" busy={at === "paying"} onClick={() => void start()}>
              Let it steal
            </Button>
          )}
        </div>
      </SheetBody>
    </>
  );
}
