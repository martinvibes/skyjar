// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { calls, type Incoming } from "@skyjar/sdk";
import { ActionButton } from "@/components/app/ActionButton";
import { CopyId } from "@/components/app/CopyId";
import { Steps, type Step } from "@/components/app/Steps";
import { Explore, Panel, Tag } from "@/components/app/ui";
import { useSession, type Member } from "@/components/session/SessionProvider";
import type { Action } from "@/lib/action";
import { sendFromAnyone } from "@/lib/check";
import { usdc, usdcOf } from "@/lib/format";
import { DEPLOYMENT, explore } from "@/lib/skyjar";
import { movedBy } from "@/lib/words";

const ASK_USDC = "3";

/** A payment the provider stole: what the payer got for it, and what the contract said. */
type Theft = { asked: Incoming; receipt: string | null; claimTx: string | null };

/** Has the provider steal a payment, then makes the contract take it back.
 *  The claim goes from this browser to Stellar. Skyjar's server is not asked. */
export function CheatDrill({ member, onDone }: { member: Member; onDone: () => void }) {
  const { refresh } = useSession();
  const [theft, setTheft] = useState<Theft | null>(null);
  const { skyjar } = member;

  const getRobbed: Action = async (say) => {
    say("Asking for a payment that the provider is told to keep.");
    const asked = await skyjar.receive({ usdc: ASK_USDC, note: "Never delivered", drill: true });
    setTheft({ asked, receipt: null, claimTx: null });
    say("The test wallet is paying it over Lightning.");
    const { preimage, reason } = await skyjar.sandbox.pay(asked);
    if (!preimage) {
      setTheft(null);
      return { ok: false, message: reason ?? "The test wallet could not pay. Try again." };
    }
    setTheft({ asked, receipt: preimage, claimTx: null });
    return { ok: true, message: `The payer has a receipt. You have nothing. The provider kept your ${ASK_USDC} USDC.` };
  };

  const claim: Action = async (say) => {
    if (!theft?.receipt) throw new Error("There is no receipt yet.");
    const { asked, receipt } = theft;
    const hash = await sendFromAnyone(calls.claimUnpaid(DEPLOYMENT, asked.invoice, receipt, asked.terms), say);
    setTheft({ ...theft, claimTx: hash });
    await refresh();
    onDone();
    return {
      ok: true,
      message: `The contract took ${usdcOf(owedFor(asked))} USDC out of the provider's deposit and paid you.`,
      links: [{ label: "Claim", href: explore.tx(hash) }],
    };
  };

  const robbed = Boolean(theft?.receipt);
  const paid = Boolean(theft?.claimTx);
  const steps: Step[] = [
    {
      title: `Someone pays you ${ASK_USDC} USDC over Lightning`,
      note: robbed ? (
        <>
          Paid, and this is the receipt: <CopyId id={theft!.receipt!} className="mt-2" />
        </>
      ) : (
        "The test wallet plays the customer. The provider is told to keep the money, so you can see what happens then."
      ),
      by: "the test wallet",
      state: robbed ? "done" : "now",
      action: robbed ? undefined : <ActionButton label="Start" title="Let a provider steal from you" action={getRobbed} />,
    },
    {
      title: "The provider keeps it",
      note: robbed ? "It took the bitcoin. Your balance has not moved, and it will not tell you why." : "It takes the bitcoin and sends you nothing.",
      by: "the provider",
      state: robbed ? "done" : "later",
      action: robbed ? <Tag tone="stop">Stolen</Tag> : undefined,
    },
    {
      title: "Show the contract the receipt",
      note: "The provider signed the invoice, and the invoice promises you the money. With the receipt, that is proof. Your browser sends it straight to Stellar, so Skyjar's server cannot get in the way.",
      by: "you, or anyone who has the receipt",
      state: paid ? "done" : robbed ? "now" : "later",
      action: robbed && !paid ? <ActionButton label="Make it pay" title="Make the provider pay" action={claim} /> : undefined,
    },
    {
      title: `You get ${theft ? usdcOf(owedFor(theft.asked)) : "3.30"} USDC`,
      note: (
        <>
          Everything you were owed and a tenth on top, out of the provider&apos;s deposit.{" "}
          {theft?.claimTx ? <Explore href={explore.tx(theft.claimTx)}>See it on Stellar</Explore> : null}
        </>
      ),
      by: "the contract",
      state: paid ? "done" : "later",
    },
  ];

  return (
    <section id="cheat" className="scroll-mt-28">
      <Panel
        title="Catch a provider that steals"
        note={`Stealing has to cost more than it brings in. Here it takes ${usdc(ASK_USDC)} USDC and loses a tenth more than that.`}
        aside={
          paid ? (
            <button type="button" className="btn-ghost" onClick={() => setTheft(null)}>
              Do it again
            </button>
          ) : null
        }
      >
        <Steps steps={steps} />
      </Panel>
    </section>
  );
}

const owedFor = (asked: Incoming) => movedBy({ ...asked, state: "made_good" });
