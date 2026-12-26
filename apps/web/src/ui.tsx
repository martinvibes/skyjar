import { useState, type ReactNode } from "react";
import { explorerTx, short } from "./api";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="label">{children}</div>;
}

export function Pill({ tone = "neutral", children }: { tone?: "neutral" | "good" | "warn" | "bad" | "info"; children: ReactNode }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function ErrorNote({ error }: { error: string | null | undefined }) {
  if (!error) return null;
  return <div className="note note-bad">{error}</div>;
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" | "good" }) {
  return <div className={`note note-${tone}`}>{children}</div>;
}

export function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn btn-ghost btn-small"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          /* clipboard unavailable */
        }
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}

export function TxLink({ hash, label }: { hash?: string; label: string }) {
  if (!hash) return null;
  return (
    <a className="tx" href={explorerTx(hash)} target="_blank" rel="noreferrer">
      <span className="tx-label">{label}</span>
      <span className="mono">{short(hash, 8, 8)}</span>
    </a>
  );
}

export function Steps({ steps }: { steps: { key: string; label: string; state: "todo" | "doing" | "done" | "failed" }[] }) {
  return (
    <ol className="steps">
      {steps.map((s) => (
        <li key={s.key} className={`step step-${s.state}`}>
          <span className="step-dot" />
          {s.label}
        </li>
      ))}
    </ol>
  );
}
