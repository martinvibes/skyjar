// SPDX-License-Identifier: Apache-2.0

"use client";

import { ButtonLink } from "@/components/ui/Button";
import { useFlows } from "@/components/flows/FlowsProvider";
import { Facts, Outside } from "@/components/ui/Page";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";
import { shortAddress } from "@/lib/format";
import { SITE } from "@/lib/site";
import { DEPLOYMENT, explore } from "@/lib/skyjar";
import { useStatus } from "@/lib/useStatus";
import { nameOfLightning } from "@/lib/words";

/** What is real here, and what is not. */
export default function NetworkFlow() {
  const { data: status } = useStatus();
  const { close } = useFlows();
  return (
    <>
      <SheetHead title="This is a test network" />
      <SheetBody>
        <p className="pb-5 text-center text-[15.5px] leading-[24px] text-pewter">
          The contract, the payments and the receipts are real. The dollars are Circle&rsquo;s test USDC, and the bitcoin is test money too. Neither is worth anything. Do not send real bitcoin.
        </p>
        <Facts
          boxed
          rows={[
            { label: "Stellar", value: "Testnet" },
            { label: "Lightning", value: status?.lightningNetwork ? nameOfLightning(status.lightningNetwork) : "Not connected" },
            { label: "USDC", value: <Outside href={explore.contract(DEPLOYMENT.token)}>{shortAddress(DEPLOYMENT.token)}</Outside> },
            { label: "Contract", value: <Outside href={explore.contract(DEPLOYMENT.contract)}>{shortAddress(DEPLOYMENT.contract)}</Outside> },
            { label: "Code", value: <Outside href={SITE.repo}>GitHub</Outside> },
          ]}
        />
        <ButtonLink look="soft" href="/docs" className="mt-5 w-full" onClick={close}>
          Read how it works
        </ButtonLink>
      </SheetBody>
    </>
  );
}
