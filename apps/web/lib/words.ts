// SPDX-License-Identifier: Apache-2.0

import { toStroops, type Incoming, type Payment } from "@skyjar/sdk";
import type { Tone } from "@/components/Tag";
import type { ActionResult } from "@/lib/action";
import { naira, usdc } from "@/lib/format";
import { explore } from "@/lib/skyjar";

// What each state of a payment is called on screen. The states themselves are
// explained in packages/sdk/src/api.ts.

export type Word = {
  text: string;
  tone: Tone;
  /** False when the money came back, or never came. */
  moved?: false;
};

const GOING_OUT: Record<Payment["state"], Word> = {
  signing: { text: "Not signed", tone: "neutral", moved: false },
  submitted: { text: "Locking", tone: "wait" },
  locked: { text: "Locked", tone: "wait" },
  paying: { text: "On its way", tone: "wait" },
  paid: { text: "Unlocking", tone: "wait" },
  settled: { text: "Paid", tone: "ok" },
  cancelling: { text: "Coming back", tone: "wait" },
  refunding: { text: "Coming back", tone: "wait" },
  refunded: { text: "Refunded", tone: "info", moved: false },
  failed: { text: "Not sent", tone: "stop", moved: false },
};

const COMING_IN: Record<Incoming["state"], Word> = {
  waiting: { text: "Waiting", tone: "wait", moved: false },
  held: { text: "Arriving", tone: "wait" },
  delivered: { text: "Received", tone: "ok" },
  settled: { text: "Received", tone: "ok" },
  returning: { text: "Going back", tone: "wait" },
  returned: { text: "Sent back", tone: "neutral", moved: false },
  expired: { text: "Expired", tone: "neutral", moved: false },
  kept: { text: "Kept by provider", tone: "stop", moved: false },
  made_good: { text: "Made good", tone: "ok" },
};

export function wordFor(record: Payment | Incoming): Word {
  return record.type === "payment" ? GOING_OUT[record.state] : COMING_IN[record.state];
}

/** What a payment moved, in stroops. A deposit that has to pay for a theft pays a tenth extra. A lock pays what is in it. */
export function movedBy(record: Payment | Incoming): bigint {
  const stroops = toStroops(record.amount);
  return record.type === "incoming" && record.state === "made_good" && !record.lock ? stroops + stroops / 10n : stroops;
}

/** Which Lightning the provider is on. Its node calls the networks what Bitcoin does. */
export function nameOfLightning(network: string): string {
  const names: Record<string, string> = {
    bitcoin: "Bitcoin",
    signet: "Mutinynet, a public test network",
    regtest: "A private test network",
  };
  return names[network] ?? network;
}

/** What is happening to a payment right now, in a sentence. */
export function progressOf({ state, kind }: Payment): string {
  switch (state) {
    case "signing":
      return "Waiting for your signature.";
    case "submitted":
      return kind === "usdc" ? "Stellar is moving your USDC." : "Stellar is locking your USDC in the contract.";
    case "locked":
      return kind === "airtime" ? "Locked. The provider is topping up the phone." : "Locked. The provider is paying over Lightning.";
    case "paying":
      return "Locked. The Lightning payment is on its way.";
    case "paid":
      return "Paid. The contract is checking the receipt.";
    case "cancelling":
      return "It could not be paid. Your USDC is on its way back.";
    case "refunding":
      return "The deadline passed. The contract is giving everything back.";
    default:
      return "Finished.";
  }
}

/** How a payment ended, for the receipt in the corner. */
export function endingOf(payment: Payment): ActionResult {
  const { state, recipient, amount, bond, drill, airtime, problem, lockTx, endTx } = payment;
  const links = [
    ...(lockTx ? [{ label: payment.kind === "usdc" ? "Transfer" : "Lock", href: explore.tx(lockTx) }] : []),
    ...(endTx ? [{ label: state === "refunded" ? "Refund" : "Settlement", href: explore.tx(endTx) }] : []),
  ];
  if (state === "settled" && airtime) {
    return { ok: true, message: `${naira(airtime.ngn)} of airtime went to ${recipient} for ${usdc(amount)} USDC.`, links };
  }
  if (state === "settled") return { ok: true, message: `You paid ${recipient}. It cost ${usdc(amount)} USDC.`, links };
  if (state === "refunded" && drill) {
    return { ok: true, message: `You got your ${usdc(amount)} USDC back, and the provider's ${usdc(bond)} on top.`, links };
  }
  if (state === "refunded") return { ok: false, message: `${problem ?? "It could not be paid."} Your ${usdc(amount)} USDC is back.`, links };
  return { ok: false, message: `${problem ?? "Stellar refused the payment."} No money moved.`, links };
}
