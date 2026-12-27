// SPDX-License-Identifier: Apache-2.0

"use client";

import { useFlows } from "@/components/flows/FlowsProvider";
import { useSession, type Member } from "@/components/session/SessionProvider";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { CopyId, CopySign } from "@/components/ui/Copy";
import { Empty, Facts, Glow, Loading, Outside, RowButton, Section } from "@/components/ui/Page";
import { shortAddress } from "@/lib/format";
import { hueOf } from "@/lib/places";
import { explore } from "@/lib/skyjar";

export function YouScreen() {
  const { status, member } = useSession();
  const { open } = useFlows();
  if (member) return <Desk member={member} />;
  if (status === "starting") return <Loading />;
  return (
    <Empty icon="person" title="Nobody is signed in" note="Sign in to get a wallet that only you can spend from.">
      <Button onClick={() => open("signIn")}>Sign in</Button>
    </Empty>
  );
}

/** Where a key is kept, in a few words. */
const KEPT = { browser: "In this browser", privy: "With Privy, behind your login", wallet: "" };

function Desk({ member: { account, identity } }: { member: Member }) {
  const { open } = useFlows();
  const { name, address, lightningAddress } = account;
  return (
    <div className="space-y-14">
      <header className="relative flex items-center gap-5">
        <Glow hue={hueOf("you")} />
        <Avatar address={address} name={name} className="h-[72px] w-[72px] text-[28px]" />
        <div className="min-w-0">
          <h1 className="truncate text-[30px] font-medium leading-tight tracking-[-0.03em] sm:text-[38px]">{name === address ? shortAddress(address) : name}</h1>
          <p className="mt-1 flex items-center gap-1 text-[15.5px] text-pewter">
            <span className="min-w-0 truncate">{lightningAddress}</span>
            <CopySign text={lightningAddress} what="your Lightning address" />
          </p>
        </div>
      </header>
      <div className="grid gap-14 lg:grid-cols-12">
        <Section title="Your account" className="lg:col-span-6">
          <RowButton icon="person" hue={hueOf("wallet")} title="Your name" note="The first half of your address." onClick={() => open("rename")} />
          <RowButton icon="key" hue={hueOf("send")} title="Your key" note={identity.via === "wallet" ? `In ${identity.keeper}` : KEPT[identity.via]} onClick={() => open("key")} />
          <RowButton icon="leave" title="Sign out" onClick={() => open("leave")} />
          <div className="mt-6">
            <Facts
              rows={[
                { label: "Stellar address", value: <CopyId id={address} what="your Stellar address" /> },
                { label: "On Stellar", value: <Outside href={explore.account(address)}>See the account</Outside> },
              ]}
            />
          </div>
        </Section>
        <Section title="What your signature allows" note="Your wallet refuses to sign anything else, even if Skyjar's server asks." className="lg:col-span-6">
          <Facts
            rows={[
              { label: "One payment", value: "Every time", note: "The amount, the invoice, the provider and the deadline are all in it. It cannot be used twice, or for more." },
              { label: "Opening your account", value: "Once", note: "Lets it hold USDC. Skyjar pays the fee, so you do not need any XLM." },
              { label: "Signing in", value: "Once per device", note: "Proves the account is yours, for your history and your links. It moves nothing." },
            ]}
          />
        </Section>
      </div>
    </div>
  );
}
