// SPDX-License-Identifier: Apache-2.0

"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { calls, type LockRecord, type OrderRecord, type PaymentRecord } from "@skyjar/sdk";
import { Tag, type Tone } from "@/components/Tag";
import { useFlows } from "@/components/flows/FlowsProvider";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { CopyId } from "@/components/ui/Copy";
import { TextArea, TextField } from "@/components/ui/Field";
import { Card, Empty, Facts, Outside, PageHeader, RowButton, Section, type Fact } from "@/components/ui/Page";
import { notify } from "@/components/ui/toast";
import { useForm } from "@/components/ui/useForm";
import { hashOf, lookUp, sendFromAnyone, type Answer } from "@/lib/check";
import { explain, type Trouble } from "@/lib/explain";
import { moment, sats, shortAddress, usdcOf } from "@/lib/format";
import { hueOf } from "@/lib/places";
import { DEPLOYMENT, explore } from "@/lib/skyjar";

export function VerifyScreen() {
  const { open } = useFlows();
  return (
    <div className="space-y-12">
      <PageHeader title="Check a payment" hue={hueOf("verify")} lede="Your browser asks the contract on Stellar itself. It works just as well if Skyjar's server is gone." />
      <Suspense fallback={<div className="h-[260px]" />}>
        <FromLink />
      </Suspense>
      <Section title="Did someone pay, and the dollars never came?">
        <RowButton
          icon="shield"
          hue={hueOf("verify")}
          title="Show the receipt to the contract"
          note="It pays the receiver, out of the lock or out of the provider's deposit. Anyone can ask for that."
          onClick={() => open("claim")}
        />
      </Section>
    </div>
  );
}

/** `?q=…` looks something up straight away. */
function FromLink() {
  const question = useSearchParams().get("q") ?? "";
  return <Desk key={question} question={question} />;
}

function Desk({ question }: { question: string }) {
  const [words, setWords] = useState(question);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const { form, attempt, problem, submit } = useForm({ words: words.trim() === "" ? "Paste something to look up." : null });

  const ask = useCallback(async (words: string) => {
    setBusy(true);
    setTrouble(null);
    try {
      setAnswer(await lookUp(words));
    } catch (error) {
      setAnswer(null);
      setTrouble(explain(error, "That could not be looked up"));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (question) void ask(question);
  }, [question, ask]);

  return (
    <div className="space-y-12">
      <Card>
        <form ref={form} noValidate onSubmit={submit(() => void ask(words))} className="space-y-3">
          <TextArea
            label="Invoice, payment hash or airtime order"
            rows={3}
            value={words}
            onChange={(event) => {
              setWords(event.target.value);
              setAnswer(null);
              setTrouble(null);
            }}
            spellCheck={false}
            placeholder="lnbc…"
            className="break-all"
            problem={problem("words")}
            attempt={attempt}
          />
          {trouble ? <Alert {...trouble} /> : null}
          <Button type="submit" busy={busy}>
            Ask the contract
          </Button>
        </form>
      </Card>
      {answer ? (
        <div className="grid animate-appear gap-14 lg:grid-cols-12">
          <Found answer={answer} again={() => ask(words)} />
          {"hash" in answer && answer.hash && answer.kind !== "nothing" ? <Receipt hash={answer.hash} /> : null}
        </div>
      ) : null}
    </div>
  );
}

type Standing = { text: string; tone: Tone; means: string };

const STANDING: Record<(PaymentRecord | OrderRecord)["state"], Standing> = {
  open: { text: "Locked", tone: "wait", means: "The dollars and the bond are in the contract. Until the deadline, only proof of payment can take them out." },
  settled: { text: "Paid", tone: "ok", means: "The contract saw proof that the other side was paid, so it paid the provider." },
  cancelled: { text: "Given back", tone: "info", means: "It could not be paid, so the provider gave everything back." },
  refunded: { text: "Refunded", tone: "info", means: "The provider missed the deadline. The payer got the dollars back, and the provider's bond." },
};

const WAITING: Record<LockRecord["state"], Standing> = {
  open: { text: "Locked", tone: "wait", means: "The dollars are in the contract. Anyone who shows it the payer's receipt sends them to the receiver." },
  claimed: { text: "Received", tone: "ok", means: "Somebody showed the contract the payer's receipt, so the receiver has the dollars." },
  returned: { text: "Taken back", tone: "neutral", means: "Nobody showed a receipt before the deadline, so the dollars went back to the provider." },
};

const DELIVERED: Standing = { text: "Delivered", tone: "ok", means: "The receiver has the dollars that go with this Lightning payment." };

function Found({ answer, again }: { answer: Answer; again: () => Promise<void> }) {
  if (answer.kind === "nothing") {
    return (
      <div className="lg:col-span-12">
        <Empty icon="look" title="The contract has nothing on this" note="It was never locked, delivered or claimed here. A payment between two Skyjar wallets goes straight from one to the other, so the contract does not know about it either." />
      </div>
    );
  }
  const late = "record" in answer && "state" in answer.record && "bond" in answer.record && answer.record.state === "open" && Date.now() / 1000 > answer.record.deadline;
  const { text, tone, means } = standingOf(answer);
  return (
    <Section
      title="What the contract says"
      note={late ? "The deadline has passed, and nobody showed a receipt. Anyone can have the contract send it all back to the payer now, and that includes you." : means}
      aside={<Tag tone={tone}>{text}</Tag>}
      className="lg:col-span-7"
    >
      <Facts rows={factsOf(answer)} />
      {late && (answer.kind === "payment" || answer.kind === "order") ? <SendBack answer={answer} again={again} /> : null}
    </Section>
  );
}

function standingOf(answer: Exclude<Answer, { kind: "nothing" }>): Standing {
  if (answer.kind === "delivery") return DELIVERED;
  return answer.kind === "lock" ? WAITING[answer.record.state] : STANDING[answer.record.state];
}

function factsOf(answer: Exclude<Answer, { kind: "nothing" }>): Fact[] {
  const receipt = "receipt" in answer && answer.receipt ? [{ label: "Receipt", value: <CopyId id={answer.receipt} what="the receipt" /> }] : [];
  switch (answer.kind) {
    case "delivery":
      return [
        { label: "Receiver", value: <Who address={answer.record.receiver} /> },
        { label: "They got", value: `${usdcOf(answer.record.amount)} USDC` },
        { label: "From the provider", value: <Who address={answer.provider} /> },
      ];
    case "lock":
      return [
        { label: "Receiver", value: <Who address={answer.record.receiver} /> },
        { label: "Locked for them", value: `${usdcOf(answer.record.amount)} USDC` },
        { label: "By the provider", value: <Who address={answer.provider} /> },
        { label: "Deadline", value: moment(answer.record.deadline) },
        ...receipt,
      ];
    default:
      return [
        { label: "Payer", value: <Who address={answer.record.payer} /> },
        { label: "Provider", value: <Who address={carrierOf(answer)} /> },
        { label: "Amount", value: `${usdcOf(answer.record.amount)} USDC` },
        { label: "The provider's bond", value: `${usdcOf(answer.record.bond)} USDC` },
        { label: "For", value: answer.kind === "payment" ? `${sats(answer.record.msat)} sats on Lightning` : "Airtime" },
        { label: "Deadline", value: moment(answer.record.deadline) },
        ...receipt,
      ];
  }
}

type Escrowed = Extract<Answer, { kind: "payment" | "order" }>;

const carrierOf = (answer: Escrowed) => (answer.kind === "payment" ? answer.record.provider : answer.record.seller);

/** A late payment, taken back for whoever made it. Nobody's permission is needed. */
function SendBack({ answer, again }: { answer: Escrowed; again: () => Promise<void> }) {
  const [said, setSaid] = useState<string | null>(null);
  const { amount, bond } = answer.record;

  async function sendBack() {
    setSaid("Getting ready");
    try {
      const provider = carrierOf(answer);
      const call = answer.kind === "payment" ? calls.refundPayment(DEPLOYMENT, provider, answer.hash) : calls.refundOrder(DEPLOYMENT, provider, answer.id);
      const tx = await sendFromAnyone(call, setSaid);
      notify.success({ title: `The payer has ${usdcOf(amount + bond)} USDC`, note: "Everything back, and the bond.", link: { label: "See it on Stellar", href: explore.tx(tx) } });
      await again();
    } catch (error) {
      notify.problem(explain(error, "It is still in the contract"));
    } finally {
      setSaid(null);
    }
  }

  return (
    <Button className="mt-6" busy={said !== null} onClick={() => void sendBack()}>
      {said ?? "Send it back to the payer"}
    </Button>
  );
}

function Who({ address }: { address: string }) {
  return <Outside href={explore.account(address)}>{shortAddress(address)}</Outside>;
}

/** Works a receipt out again: its sha256 has to be the payment hash. */
function Receipt({ hash }: { hash: string }) {
  const [receipt, setReceipt] = useState("");
  const typed = receipt.trim() !== "";
  const opens = hashOf(receipt);
  const fits = opens === hash;
  const wrong = !typed || fits ? null : opens === null ? "A receipt is 64 characters long, from 0 to 9 and a to f." : "This receipt is for another payment.";
  return (
    <Section title="Check a receipt" note="Whoever paid has it. Its sha256 has to be the payment hash, which is what the contract checks too." className="lg:col-span-5">
      <div className="pt-3">
        <TextField
          label="Receipt"
          value={receipt}
          onChange={(event) => setReceipt(event.target.value)}
          placeholder="64 letters and digits"
          spellCheck={false}
          autoComplete="off"
          problem={wrong}
          hint={fits ? <span className="text-mint">It fits. This payment was made.</span> : null}
        />
      </div>
      <Facts
        rows={[
          { label: "Payment hash", value: <CopyId id={hash} what="the payment hash" /> },
          { label: "sha256 of the receipt", value: opens ? <CopyId id={opens} what="the sha256" /> : <span className="text-ash">…</span> },
        ]}
      />
    </Section>
  );
}
