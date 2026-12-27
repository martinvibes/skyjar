// SPDX-License-Identifier: Apache-2.0

"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { NO_DRAFT, type Draft } from "@/components/flows/flows";
import { History } from "@/components/money/History";
import { SendForm } from "@/components/money/SendForm";
import { Spinner } from "@/components/ui/Button";
import { Card, PageHeader, RowButton, Section } from "@/components/ui/Page";
import { notify } from "@/components/ui/toast";
import { tidyAmount } from "@/lib/amount";
import { explain } from "@/lib/explain";
import { hueOf } from "@/lib/places";
import { visitor } from "@/lib/skyjar";
import type { Transfer } from "@/lib/words";

const TILL_SATS = 5_000;

export function SendScreen() {
  return (
    <div className="space-y-14">
      <PageHeader title="Send" hue={hueOf("send")} lede="Pay any Lightning invoice or address with your dollars. A contract holds them until there is proof that the other side got paid." />
      <Suspense fallback={<div className="h-[440px]" />}>
        <FromLink />
      </Suspense>
      <History title="Sent" keep={isSent} empty={{ icon: "out", title: "Nothing sent yet", note: "Your payments show up here, each with its receipt." }} />
    </div>
  );
}

const isSent = (transfer: Transfer, address: string) => transfer.type === "payment" && transfer.payer === address;

/** `?to=…&amount=…` fills the form in. `drill=1` has the provider do nothing. */
function FromLink() {
  const query = useSearchParams();
  const start = { ...NO_DRAFT, to: query.get("to") ?? "", amount: tidyAmount(query.get("amount") ?? ""), drill: query.get("drill") === "1" };
  return <Composer key={query.toString()} start={start} />;
}

function Composer({ start }: { start: Draft }) {
  const [draft, setDraft] = useState(start);
  const [writing, setWriting] = useState(false);

  function fill(part: Partial<Draft>) {
    setDraft({ ...NO_DRAFT, ...part });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function askForInvoice() {
    setWriting(true);
    try {
      fill({ to: await visitor.sandbox.invoice(TILL_SATS, "Coffee and a bun") });
    } catch (error) {
      notify.problem(explain(error, "The shop did not write an invoice"));
    } finally {
      setWriting(false);
    }
  }

  return (
    <div className="grid gap-12 lg:grid-cols-12 lg:gap-14">
      <Card className="lg:col-span-7">
        <SendForm draft={draft} onDraft={setDraft} />
      </Card>
      <Section title="Nobody to pay?" note="It is all test money, so try one of these." className="lg:col-span-5">
        <RowButton icon="wallet" hue={hueOf("send")} title="Pay a shop" note="A Lightning wallet that has never heard of Stellar." onClick={() => fill({ to: "shop", amount: "2" })} />
        <RowButton
          icon="look"
          hue={hueOf("links")}
          title="Pay an invoice"
          note={`The shop writes one for ${TILL_SATS.toLocaleString("en-US")} sats, like a till would.`}
          aside={writing ? <Spinner className="h-[18px] w-[18px] text-ash" /> : undefined}
          onClick={() => void askForInvoice()}
        />
        <RowButton
          icon="shield"
          hue={hueOf("provider")}
          title="Watch a provider do nothing"
          note="Your money comes back, with some of its own."
          onClick={() => fill({ to: "shop", amount: "2", drill: true })}
        />
      </Section>
    </div>
  );
}
