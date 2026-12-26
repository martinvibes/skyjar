// SPDX-License-Identifier: Apache-2.0

"use client";

import Link from "next/link";
import { isFinal, type Payment } from "@skyjar/sdk";
import { CopyId } from "@/components/app/CopyId";
import { Steps, type Step } from "@/components/app/Steps";
import { Explore } from "@/components/app/ui";
import { sats, usdc } from "@/lib/format";
import { explore } from "@/lib/skyjar";
import { useNow } from "@/lib/useNow";

/** A payment on its way, one step after another, each with its proof. */
export function Journey({ payment }: { payment: Payment }) {
  const now = useNow(!isFinal(payment));
  const steps = payment.kind === "usdc" ? [transfer(payment)] : [lock(payment), carryOut(payment, now), unlock(payment)];
  return <Steps narrow steps={steps} />;
}

function transfer({ state, recipient, problem, lockTx }: Payment): Step {
  return {
    title: `Your dollars go straight to ${recipient}`,
    note: (
      <>
        {problem ?? "They have a Skyjar wallet, so nobody stands in between and nobody takes a fee."} <Proof tx={lockTx} />
      </>
    ),
    state: state === "settled" ? "done" : state === "failed" ? "stopped" : "now",
  };
}

function lock({ state, amount, bond, airtime, problem, lockTx }: Payment): Step {
  const failed = state === "failed";
  const until = airtime ? "They stay there until the top-up is sent or fails." : "Neither of you can touch them now.";
  return {
    title: "The contract locks your dollars",
    note: (
      <>
        {failed ? problem : `It holds your ${usdc(amount)} USDC and ${usdc(bond)} of the provider's own. ${until}`}{" "}
        <Proof tx={lockTx} />
      </>
    ),
    state: failed ? "stopped" : state === "submitted" ? "now" : "done",
  };
}

function carryOut(payment: Payment, now: number): Step {
  const { state, airtime, msat, recipient, preimage, problem, drill, deadline } = payment;
  const title = drill ? "The provider does nothing" : airtime ? `The provider tops up ${airtime.phone}` : `The provider pays ${recipient}`;
  if (state === "submitted" || state === "failed") return { title, note: "It pays first, from its own money.", state: "later" };
  if (state === "paid" || state === "settled") {
    return {
      title,
      note: preimage ? (
        <>
          Paid. Whoever got the money gave out this receipt: <CopyId id={preimage} className="mt-2" />
        </>
      ) : (
        "Sent."
      ),
      state: "done",
    };
  }
  if (state === "cancelling" || state === "refunding" || state === "refunded") {
    return { title, note: problem ?? "It could not be done.", state: "stopped" };
  }
  if (drill) {
    const left = Math.max(0, Math.ceil(deadline - now / 1000));
    return { title, note: left > 0 ? `You asked it to. The deadline is in ${left} s.` : "The deadline has passed.", state: "now" };
  }
  return { title, note: airtime ? "The top-up is on its way." : `${sats(msat ?? 0)} sats are on their way over Lightning.`, state: "now" };
}

function unlock({ state, amount, bond, drill, hash, airtime, endTx }: Payment): Step {
  const back = drill || state === "cancelling" || state === "refunding" || state === "refunded";
  const over = state === "settled" || state === "refunded";
  if (back) {
    return {
      title: drill ? "You get your dollars, and the bond" : "You get your dollars back",
      note: (
        <>
          {drill
            ? `After the deadline the contract gives you ${usdc(amount)} back and ${usdc(bond)} more. Anyone may ask it to, so this works even if Skyjar is gone.`
            : `All ${usdc(amount)} USDC. The provider earns nothing.`}{" "}
          {drill && !over && hash ? <Link href={`/verify?q=${hash}`} className="text-sky underline underline-offset-4">Do it yourself</Link> : null}
          <Proof tx={endTx} />
        </>
      ),
      state: over ? "done" : state === "refunding" || state === "cancelling" ? "now" : "later",
    };
  }
  return {
    title: airtime ? "The provider gets paid" : "The receipt unlocks the dollars",
    note: (
      <>
        {airtime ? "It says the airtime was sent, and the contract pays it." : "The contract checks the receipt against the invoice. Only then is the provider paid."}{" "}
        <Proof tx={endTx} />
      </>
    ),
    state: over ? "done" : state === "paid" ? "now" : "later",
  };
}

function Proof({ tx }: { tx: string | null }) {
  return tx ? <Explore href={explore.tx(tx)}>See it on Stellar</Explore> : null;
}
