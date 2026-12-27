// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { useFlows, useMember } from "@/components/flows/FlowsProvider";
import { useSession } from "@/components/session/SessionProvider";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { SheetBody, SheetHead } from "@/components/ui/Sheet";
import { notify } from "@/components/ui/toast";
import { useForm } from "@/components/ui/useForm";
import { explain } from "@/lib/explain";
import { SITE } from "@/lib/site";

/** Choosing the name people pay you at. */
export default function RenameFlow() {
  const { account } = useMember();
  const { rename } = useSession();
  const { close } = useFlows();
  const [name, setName] = useState(account.name === account.address ? "" : account.name);
  const [busy, setBusy] = useState(false);
  /** What the server said about the name that was tried last. */
  const [refused, setRefused] = useState<string | null>(null);
  const { form, attempt, problem, submit } = useForm({ name: problemWithName(name) });

  async function save() {
    setBusy(true);
    try {
      const { lightningAddress } = await rename(name);
      notify.success({ title: "That is your name now", note: `People can pay you at ${lightningAddress}.` });
      close();
    } catch (error) {
      setRefused(explain(error).note);
      setBusy(false);
    }
  }

  return (
    <>
      <SheetHead title="Your name" />
      <SheetBody>
        <form ref={form} noValidate onSubmit={submit(() => void save())} className="space-y-3">
          <TextField
            label="Your name"
            value={name}
            onChange={(event) => {
              setRefused(null);
              setName(event.target.value.toLowerCase().trim());
            }}
            maxLength={30}
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            problem={refused ?? problem("name")}
            attempt={attempt}
            hint="Letters, digits and dashes."
            after={<span className="max-w-[45%] truncate text-[15px] text-ash">@{SITE.host}</span>}
          />
          <p className="px-1 pb-2 text-[14.5px] leading-[22px] text-pewter">It is the first half of your Lightning address. The names you had before keep working.</p>
          <Button type="submit" className="w-full" busy={busy}>
            Save the name
          </Button>
        </form>
      </SheetBody>
    </>
  );
}

/** The server has the last word, on which names are taken. */
function problemWithName(name: string): string | null {
  if (name.length < 3) return "At least three characters.";
  if (!/^[a-z0-9-]+$/.test(name)) return "Only letters, digits and dashes.";
  return /^-|--|-$/.test(name) ? "A dash goes between two other characters." : null;
}
