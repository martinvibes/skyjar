// SPDX-License-Identifier: Apache-2.0

"use client";

import { useState } from "react";
import { shortId } from "@/lib/format";

/** Copies text, and says so for a moment. */
export function CopyButton({ text, label = "Copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard refused (insecure origin): the text stays selectable.
    }
  }
  return (
    <button
      type="button"
      onClick={() => void copy()}
      className={`shrink-0 text-[11px] font-semibold uppercase tracking-[0.12em] text-ash transition hover:text-paper ${className}`}
    >
      {copied ? <span className="text-mint">Copied</span> : label}
    </button>
  );
}

/** A long id (an address, a hash, an invoice), shortened, with the whole of it
 *  one click away. */
export function CopyId({ id, href, className = "" }: { id: string; href?: string; className?: string }) {
  const text = <span className="min-w-0 truncate font-mono text-[12px] text-smoke">{shortId(id)}</span>;
  return (
    <span className={`inline-flex min-w-0 items-center justify-between gap-3 ${className}`} title={id}>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="min-w-0 underline decoration-white/30 underline-offset-4 hover:decoration-paper">
          {text}
        </a>
      ) : (
        text
      )}
      <CopyButton text={id} />
    </span>
  );
}
