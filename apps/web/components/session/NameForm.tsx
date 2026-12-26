// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { AskForm } from "@/components/app/AskForm";
import { Field } from "@/components/app/ui";
import { useSession, type Member } from "@/components/session/SessionProvider";
import { SITE } from "@/lib/site";

/** Choosing the name people pay you at. */
export function NameForm({ member: { account } }: { member: Member }) {
  const { rename } = useSession();
  const [name, setName] = useState(account.name);
  return (
    <AskForm
      label="Save the name"
      variant="ghost"
      disabled={name.trim() === "" || name.trim() === account.name}
      ask={async () => setName((await rename(name.trim())).name)}
    >
      <Field label="Your name">
        <span className="field flex items-center gap-1 focus-within:border-paper">
          <input
            value={name}
            onChange={(event) => setName(event.target.value.toLowerCase())}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={30}
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
          <span className="hidden shrink-0 text-ash sm:inline">@{SITE.host}</span>
        </span>
      </Field>
      <p className="text-[13px] leading-relaxed text-ash">
        <span className="sm:hidden">Your address is this name and @{SITE.host}. </span>
        Letters, digits and dashes. An old name keeps working after you change it.
      </p>
    </AskForm>
  );
}
