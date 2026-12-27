// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useState } from "react";
import { Button, type Look } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { notify } from "@/components/ui/toast";
import { shortId } from "@/lib/format";

const SAID_MS = 1_600;

/** Puts text on the clipboard. `copied` is true for a moment after that. */
function useCopy(text: string) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), SAID_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      notify.problem({ title: "Your browser would not copy it", note: "Select the text and copy it yourself." });
    }
  }
  return { copied, copy: () => void copy() };
}

/** Two sheets of paper that turn into a tick. */
function Sign({ copied }: { copied: boolean }) {
  return copied ? (
    <Icon key="copied" name="check" className="h-[18px] w-[18px] animate-pop text-mint" />
  ) : (
    <Icon key="copy" name="copy" className="h-[18px] w-[18px] animate-pop" />
  );
}

export function CopyButton({ text, label = "Copy", look = "soft", className = "" }: { text: string; label?: string; look?: Look; className?: string }) {
  const { copied, copy } = useCopy(text);
  return (
    <Button look={look} onClick={copy} className={className}>
      <Sign copied={copied} />
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </Button>
  );
}

/** Only the sign, for the end of a line. `what` says what it copies. */
export function CopySign({ text, what, className = "" }: { text: string; what: string; className?: string }) {
  const { copied, copy } = useCopy(text);
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : `Copy ${what}`}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-pill text-ash transition hover:bg-white/[0.08] hover:text-paper ${className}`}
    >
      <Sign copied={copied} />
    </button>
  );
}

/** A long id, cut short, with the whole of it one press away. */
export function CopyId({ id, what }: { id: string; what: string }) {
  return (
    <span className="-my-1.5 -mr-1.5 inline-flex max-w-full items-center gap-1" title={id}>
      <span className="truncate font-mono text-[13px]">{shortId(id)}</span>
      <CopySign text={id} what={what} />
    </span>
  );
}
