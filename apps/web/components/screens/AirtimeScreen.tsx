// SPDX-License-Identifier: Apache-2.0

"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AirtimeForm, type TopUp } from "@/components/money/AirtimeForm";
import { History } from "@/components/money/History";
import { CopySign } from "@/components/ui/Copy";
import { Card, Facts, PageHeader, RowButton, Section } from "@/components/ui/Page";
import { hueOf } from "@/lib/places";
import { SITE } from "@/lib/site";
import type { Transfer } from "@/lib/words";

/** Top-ups to numbers that end like this fail on purpose. */
const FAILS = "0803 123 0000";
const NUMBER_ADDRESS = `08031234567@${SITE.host}`;

export function AirtimeScreen() {
  return (
    <div className="space-y-14">
      <PageHeader title="Airtime" hue={hueOf("airtime")} lede="Top up a Nigerian phone with your dollars. A contract holds them while the provider sends the airtime." />
      <Suspense fallback={<div className="h-[440px]" />}>
        <FromLink />
      </Suspense>
      <History title="Top-ups" keep={isTopUp} empty={{ icon: "phone", title: "No top-ups yet", note: "The phones you top up show here." }} />
    </div>
  );
}

const isTopUp = (transfer: Transfer) => transfer.type === "payment" && transfer.kind === "airtime";

/** `?phone=…` fills the form in. */
function FromLink() {
  const phone = useSearchParams().get("phone") ?? "";
  return <Desk key={phone} phone={phone} />;
}

function Desk({ phone }: { phone: string }) {
  const [topUp, setTopUp] = useState<TopUp>({ phone, ngn: "500" });
  return (
    <div className="grid gap-12 lg:grid-cols-12 lg:gap-14">
      <Card className="lg:col-span-7">
        <AirtimeForm topUp={topUp} onTopUp={setTopUp} />
      </Card>
      <div className="space-y-10 lg:col-span-5">
        <Section title="What is real here" note="The locking, the paying and the refund are. The top-up itself is simulated for now, so no phone gets any airtime.">
          <RowButton
            icon="return"
            hue={hueOf("airtime")}
            title="See a top-up fail"
            note="This number always does. The contract gives you everything back."
            onClick={() => {
              setTopUp({ phone: FAILS, ngn: "500" });
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        </Section>
        <Section title="From any Lightning wallet" note="A phone number at this site is a Lightning address. Whoever pays it tops up that phone, without a Skyjar wallet.">
          <Facts
            rows={[
              {
                label: NUMBER_ADDRESS,
                value: <CopySign text={NUMBER_ADDRESS} what="the address" className="-my-1.5" />,
              },
            ]}
          />
        </Section>
      </div>
    </div>
  );
}
