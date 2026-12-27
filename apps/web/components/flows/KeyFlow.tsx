// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { useMember } from "@/components/flows/FlowsProvider";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/Copy";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";
import { browserSecret } from "@/lib/session/browserKey";

/** Where the key to the wallet is, and how to take it along. */
export default function KeyFlow() {
  const { identity } = useMember();
  const { privy } = useSession();
  return (
    <>
      <SheetHead title="Your key" />
      <SheetBody className="space-y-5 text-[15.5px] leading-[24px] text-pewter">
        {identity.via === "browser" ? (
          <BrowserKey />
        ) : identity.via === "privy" ? (
          <>
            <p>Privy keeps it behind your login. Skyjar never sees it. You can take it with you, into any other Stellar wallet.</p>
            <Button className="w-full" onClick={() => void privy?.exportKey()}>
              Export the key
            </Button>
          </>
        ) : (
          <p>{identity.keeper} keeps it, and asks you before it signs anything. To use it somewhere else, export it there.</p>
        )}
      </SheetBody>
    </>
  );
}

function BrowserKey() {
  const [shown, setShown] = useState(false);
  const secret = browserSecret() ?? "";
  return (
    <>
      <p>It is in this browser and nowhere else. If the browser&rsquo;s data is cleared, the wallet is gone, so save the key if you want to keep it. Whoever has it can spend your money.</p>
      <p className={`break-all rounded-field bg-white/[0.05] p-4 font-mono text-[14px] leading-6 text-paper transition duration-300 ${shown ? "" : "select-none blur-[7px]"}`} aria-hidden={!shown}>
        {shown ? secret : "S".padEnd(56, "•")}
      </p>
      {shown ? (
        <CopyButton text={secret} label="Copy the key" look="solid" className="w-full" />
      ) : (
        <Button className="w-full" onClick={() => setShown(true)}>
          Show the key
        </Button>
      )}
    </>
  );
}
