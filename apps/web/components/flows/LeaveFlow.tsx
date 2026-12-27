// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { useFlows } from "@/components/flows/FlowsProvider";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/Button";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";
import { notify } from "@/components/ui/toast";
import { forgetBrowserKey } from "@/lib/session/browserKey";

/** Signing out. A wallet that lives in this browser stays in it, unless it is told to go. */
export default function LeaveFlow() {
  const { member, leave } = useSession();
  const { close } = useFlows();
  // Signing out must not change what this sheet says while it closes.
  const [ours] = useState(member?.identity.via === "browser");
  const [sure, setSure] = useState(false);

  function out(forget: boolean) {
    close();
    void leave();
    if (forget) forgetBrowserKey();
    notify.info(forget ? { title: "The wallet is deleted", note: "This browser no longer has its key." } : { title: "You are signed out" });
  }

  return (
    <>
      <SheetHead title={sure ? "Delete this wallet?" : "Sign out?"} />
      <SheetBody className="space-y-2.5">
        <p key={String(sure)} className="animate-appear pb-4 text-center text-[15.5px] leading-[24px] text-pewter">
          {sure
            ? "Whatever is in it is lost, unless you saved the key somewhere else. Nobody can bring it back."
            : ours
              ? "Your wallet stays in this browser. Sign in here again and it opens."
              : "Your wallet stays yours. Sign in the same way and it opens again."}
        </p>
        {sure ? (
          <>
            <Button className="w-full !bg-rose hover:!bg-rose/85" onClick={() => out(true)}>
              Delete it for good
            </Button>
            <Button look="quiet" className="w-full" onClick={() => setSure(false)}>
              Keep it
            </Button>
          </>
        ) : (
          <>
            <Button className="w-full" onClick={() => out(false)}>
              Sign out
            </Button>
            {ours ? (
              <Button look="quiet" className="w-full" onClick={() => setSure(true)}>
                Delete the wallet from this browser
              </Button>
            ) : null}
          </>
        )}
      </SheetBody>
    </>
  );
}
