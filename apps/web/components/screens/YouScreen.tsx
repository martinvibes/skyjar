// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { CopyButton } from "@/components/app/CopyId";
import { PageHeader, Panel, Rows } from "@/components/app/ui";
import { AccountStrip } from "@/components/session/AccountStrip";
import { Members } from "@/components/session/Members";
import { NameForm } from "@/components/session/NameForm";
import { useSession, type Member } from "@/components/session/SessionProvider";
import { browserSecret, forgetBrowserKey } from "@/lib/session/browserKey";
import { hueOf } from "@/lib/places";

export function YouScreen() {
  return (
    <div className="space-y-12">
      <PageHeader
        kicker="Your own account"
        title="You"
        hue={hueOf("you")}
        lede="A wallet that only you can spend from. Every payment is signed where your key is, and names one amount for one purpose."
      />
      <Members>{(member) => <Desk member={member} />}</Members>
    </div>
  );
}

function Desk({ member }: { member: Member }) {
  return (
    <>
      <AccountStrip member={member} />
      <div className="grid gap-6 lg:grid-cols-12">
        <Panel title="Your name" note="It is the first half of your Lightning address, and all a friend on Skyjar needs to pay you." className="lg:col-span-7">
          <NameForm member={member} />
        </Panel>
        <Panel title="Your key" note="Whoever has it has your money. Skyjar does not, and cannot get it back for you." className="lg:col-span-5">
          <Key member={member} />
        </Panel>
      </div>
      <Panel title="What your signature allows" note="Your wallet refuses to sign anything else, even if Skyjar's server asks for it.">
        <Rows
          items={[
            { title: "One payment", note: "The amount, the invoice, the provider and the deadline are all in what you sign. It cannot be used twice, or for more.", aside: "Every time" },
            { title: "Opening your wallet", note: "Lets your account hold USDC. Skyjar pays for it, so you do not need any XLM.", aside: "Once" },
            { title: "Signing in", note: "A sentence that proves the account is yours, for your history and your links. It moves nothing.", aside: "Once per device" },
          ].map((row) => ({ ...row, aside: <span className="label-data">{row.aside}</span> }))}
        />
      </Panel>
    </>
  );
}

function Key({ member: { identity } }: { member: Member }) {
  const { privy } = useSession();
  if (identity.via === "browser") return <BrowserKey />;
  if (identity.via === "wallet") return <Words>{identity.keeper} keeps it, and asks you before it signs anything. To take it elsewhere, export it there.</Words>;
  return (
    <>
      <Words>Privy keeps it behind your login, and you can take it with you whenever you want.</Words>
      <button type="button" className="btn-ghost" disabled={!privy} onClick={() => void privy?.exportKey()}>
        Export the key
      </button>
    </>
  );
}

function BrowserKey() {
  const { leave } = useSession();
  const [shown, setShown] = useState(false);
  const [sure, setSure] = useState(false);
  const secret = browserSecret() ?? "";

  async function forget() {
    await leave();
    forgetBrowserKey();
  }

  return (
    <>
      <Words>This browser keeps it, in its own storage. If the browser&apos;s data is cleared, the wallet is gone. Save the key if you want to keep it.</Words>
      {shown ? (
        <div className="space-y-2">
          <p className="break-all border border-white/10 bg-coal p-3 font-mono text-[12px] leading-relaxed text-smoke">{secret}</p>
          <CopyButton text={secret} label="Copy the key" />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-ghost" onClick={() => setShown((now) => !now)}>
          {shown ? "Hide the key" : "Show the key"}
        </button>
        <button type="button" className="btn-ghost" onClick={() => (sure ? void forget() : setSure(true))}>
          {sure ? "Yes, delete it for good" : "Delete it and start over"}
        </button>
      </div>
      {sure ? <p className="text-[13px] leading-relaxed text-rose">Whatever is in this wallet is lost, unless you saved the key.</p> : null}
    </>
  );
}

function Words({ children }: { children: React.ReactNode }) {
  return <p className="text-[15px] leading-relaxed text-smoke">{children}</p>;
}
