// SPDX-License-Identifier: Apache-2.0

import { toStroops, type Activity, type Deposit, type Incoming, type Payment } from "@skyjar/sdk";
import type { Tone } from "@/components/Tag";
import type { IconName } from "@/components/ui/Icon";
import type { Notice } from "@/components/ui/toast";
import { naira, sats, shortAddress, usdc, usdcOf, whoIs } from "@/lib/format";

// What a payment is called on screen, at every point of its life. The states
// themselves are explained in packages/sdk/src/api.ts.

/** Money that went out, or money that came in. */
export type Transfer = Activity;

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
  paid: { text: "Paid", tone: "ok" },
  settled: { text: "Paid", tone: "ok" },
  cancelling: { text: "Coming back", tone: "wait" },
  refunding: { text: "Coming back", tone: "wait" },
  refunded: { text: "Came back", tone: "info", moved: false },
  failed: { text: "Not sent", tone: "stop", moved: false },
};

const COMING_IN: Record<Incoming["state"], Word> = {
  waiting: { text: "Waiting", tone: "neutral", moved: false },
  held: { text: "Arriving", tone: "wait" },
  delivered: { text: "Received", tone: "ok" },
  settled: { text: "Received", tone: "ok" },
  returning: { text: "Going back", tone: "wait" },
  returned: { text: "Sent back", tone: "neutral", moved: false },
  expired: { text: "Expired", tone: "neutral", moved: false },
  kept: { text: "Kept by the provider", tone: "stop", moved: false },
  made_good: { text: "Made good", tone: "ok" },
};

export function wordFor(transfer: Transfer): Word {
  return transfer.type === "payment" ? GOING_OUT[transfer.state] : COMING_IN[transfer.state];
}

/** Which way the money goes, for whoever has this address. */
export const cameIn = (transfer: Transfer, address: string): boolean => transfer.type !== "payment" || transfer.payer !== address;
export const wentOut = (transfer: Transfer, address: string): boolean => !cameIn(transfer, address);

/** Over, as far as people are concerned. What may still follow is the contract
 *  paying the provider back, and nobody has to wait for that. */
const ENDED: ReadonlySet<string> = new Set<Transfer["state"]>([
  "paid",
  "settled",
  "refunded",
  "failed",
  "delivered",
  "returned",
  "expired",
  "kept",
  "made_good",
]);

export const hasEnded = ({ state }: { state: string }): boolean => ENDED.has(state);

/** The money is where it was meant to go. */
const ARRIVED: ReadonlySet<string> = new Set<Transfer["state"]>(["paid", "delivered", "settled"]);

export const hasArrived = ({ state }: { state: string }): boolean => ARRIVED.has(state);

/** Something is happening to it right now. An invoice nobody has paid yet can wait. */
export const isMoving = (transfer: Transfer): boolean => !hasEnded(transfer) && transfer.state !== "waiting";

export const idOf = (transfer: Transfer): string => (transfer.type === "incoming" ? transfer.hash : transfer.id);

/** What a payment moved, in stroops. A deposit that has to pay for a theft pays a tenth extra. A lock pays what is in it. */
export function movedBy(transfer: Transfer): bigint {
  const stroops = toStroops(transfer.amount);
  return transfer.type === "incoming" && transfer.state === "made_good" && !transfer.lock ? stroops + stroops / 10n : stroops;
}

/** Where a payment stands: one line to read, and one to understand it. */
export type Story = { title: string; note: string };

/** The story of money that went out, told to the person who sent it. */
export function storyOfPayment({ state, kind, recipient, amount, bond, msat, airtime, drill, problem }: Payment): Story {
  const dollars = `${usdc(amount)} USDC`;
  switch (state) {
    case "signing":
      return { title: "Waiting for your signature", note: `It allows ${dollars} for this one payment, and nothing else.` };
    case "submitted":
      if (kind === "usdc") return { title: "Sending your dollars", note: `${dollars}, straight to ${whoIs(recipient)}.` };
      return { title: "Locking your dollars", note: `A contract holds your ${usdc(amount)}, and ${usdc(bond)} of the provider's own money next to it.` };
    case "locked":
    case "paying":
      if (drill) return { title: "Locked, and nothing happens", note: "The provider ignores you, as it was told to. When its time is up, everything goes to you." };
      if (airtime) return { title: "Topping up the phone", note: `Your dollars stay locked until ${airtime.phone} has its airtime.` };
      return { title: state === "locked" ? "Locked. Now the provider pays" : "Paying over Lightning", note: "The provider spends its own money first. Only the receipt gets it yours." };
    case "paid":
    case "settled":
      if (airtime) return { title: `${naira(airtime.ngn)} of airtime sent`, note: `${airtime.phone} has it. You paid ${dollars}.` };
      return { title: "Paid", note: `${whoIs(recipient)} got ${kind === "usdc" ? dollars : `${sats(msat ?? 0)} sats`}.` };
    case "cancelling":
      return { title: "It could not be paid", note: "Your dollars are on their way back to you." };
    case "refunding":
      return { title: "Time is up", note: "The contract is handing everything over to you." };
    case "refunded":
      if (drill) return { title: `You got ${usdcOf(toStroops(amount) + toStroops(bond))} USDC`, note: `Your ${usdc(amount)} came back, and ${usdc(bond)} of the provider's own money came with it.` };
      return { title: "Your dollars are back", note: `${problem ?? "It could not be paid."} It cost you nothing.` };
    case "failed":
      return { title: "Not sent", note: `${problem ?? "Stellar refused the payment."} No money moved.` };
  }
}

/** The story of money that comes in. It is told to the receiver, or to whoever
 *  pays when `receiver` names someone else. */
export function storyOfIncoming(incoming: Incoming, receiver?: string): Story {
  const { state, amount, msat, lock, preimage, problem } = incoming;
  const dollars = `${usdc(amount)} USDC`;
  switch (state) {
    case "waiting":
      return { title: "Waiting to be paid", note: "The code works for whoever scans it first." };
    case "held":
      return { title: "The bitcoin is here", note: `It stays on hold until the ${dollars} ${lock ? "are out of the lock" : "are delivered"}.` };
    case "delivered":
    case "settled":
      if (receiver) return { title: "Paid", note: `${receiver} got ${dollars}. Your wallet keeps the receipt.` };
      return { title: `You got ${dollars}`, note: preimage === null && state === "settled" ? "Straight from another Skyjar wallet." : `Someone sent ${sats(msat)} sats, and you got dollars.` };
    case "returning":
      return { title: "The payment is going back", note: problem ?? "The dollars could not be delivered, so the bitcoin goes back to whoever sent it." };
    case "returned":
      return { title: "The payment went back", note: problem ?? "The dollars could not be delivered, so whoever paid has their bitcoin again." };
    case "expired":
      return { title: "Nobody paid in time", note: "This code no longer works. A new one takes a second." };
    case "kept":
      return { title: "Stolen", note: `The provider took the bitcoin and kept your ${dollars}. Whoever paid has the receipt.` };
    case "made_good":
      return {
        title: `You got ${usdcOf(movedBy(incoming))} USDC`,
        note: lock ? "The receipt opened the lock." : "Everything you were owed and a tenth on top, out of the provider's deposit.",
      };
  }
}

function storyOfDeposit({ from, amount, gift }: Deposit): Story {
  if (gift) return { title: `You got ${usdc(amount)} test dollars`, note: "Skyjar gave them to you to try things with." };
  return { title: `You got ${usdc(amount)} USDC`, note: `${shortAddress(from)} sent them straight to your Stellar address.` };
}

/** The story of a transfer, told to whoever has this address. */
export function storyOf(transfer: Transfer, address: string): Story {
  if (transfer.type === "deposit") return storyOfDeposit(transfer);
  if (transfer.type === "incoming") return storyOfIncoming(transfer);
  if (transfer.payer !== address) return { title: `You got ${usdc(transfer.amount)} USDC`, note: "Straight from another Skyjar wallet." };
  return storyOfPayment(transfer);
}

/** The same as news, for the corner of the screen. */
export function newsOf(transfer: Transfer, address: string): { kind: "success" | "problem" | "info"; notice: Notice } | null {
  // Test dollars are asked for, and whoever asks is told right there.
  if (transfer.state === "expired" || (transfer.type === "deposit" && transfer.gift)) return null;
  const { tone } = wordFor(transfer);
  const good = tone === "ok" || (transfer.type === "payment" && transfer.drill && transfer.state === "refunded");
  return { kind: good ? "success" : tone === "stop" ? "problem" : "info", notice: storyOf(transfer, address) };
}

/** One line of the activity: who or what for, how, and whose logo or which sign goes with it. */
export function lineOf(transfer: Transfer, address: string): { title: string; how: string; icon: IconName; operator?: string } {
  if (transfer.type === "deposit") {
    return transfer.gift ? { title: "Test dollars", how: "From Skyjar", icon: "plus" } : { title: "Deposit", how: `From ${shortAddress(transfer.from)}`, icon: "in" };
  }
  if (transfer.type === "incoming") {
    const direct = transfer.preimage === null && transfer.state === "settled";
    return { title: transfer.note || "Someone paid you", how: direct ? "From a Skyjar wallet" : "Over Lightning", icon: "in" };
  }
  if (transfer.payer !== address) return { title: "Someone paid you", how: "From a Skyjar wallet", icon: "in" };
  if (transfer.airtime) return { title: transfer.airtime.phone, how: `${transfer.airtime.operator} airtime`, icon: "phone", operator: transfer.airtime.operator };
  return { title: whoIs(transfer.recipient), how: transfer.kind === "usdc" ? "Straight in USDC" : "Over Lightning", icon: "out" };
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

/** Which wallets can pay into it. It is a test network, so not all of them. */
export function whoCanPay(network?: string | null): string {
  if (network === "signet") return "This is Lightning on Mutinynet, a public test network. Use a wallet that is set to it.";
  return "This is Lightning on a test network, so real wallets such as Cash App cannot pay it yet.";
}
