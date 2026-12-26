import { useState } from "react";
import type { Keypair } from "@stellar/stellar-sdk";
import type { Payment, Quote, ResolveResult } from "@skyjar/sdk";
import { skyjar } from "../api";
import { Card, Copy, ErrorNote, Label, Note, Pill, Steps, TxLink } from "../ui";

interface Props {
  wallet: Keypair;
  refreshBalance: () => void;
  onTopup: (phone: string) => void;
}

const NEEDS_AMOUNT = new Set(["lightning_address", "cashtag", "lnurl"]);

export default function Pay({ wallet, refreshBalance, onTopup }: Props) {
  const [input, setInput] = useState("");
  const [amountUsdc, setAmountUsdc] = useState("");
  const [resolved, setResolved] = useState<ResolveResult | null>(null);
  const [busy, setBusy] = useState<"quote" | "pay" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);

  const kind = resolved?.resolved.kind ?? "";
  const quote: Quote | null = resolved?.quote ?? null;

  async function getQuote() {
    setError(null);
    setPayment(null);
    setBusy("quote");
    try {
      const r = await skyjar.resolve(input.trim(), amountUsdc ? { amountUsdc: amountUsdc.trim() } : {});
      setResolved(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function pay() {
    if (!quote) return;
    setError(null);
    setBusy("pay");
    try {
      const p = await skyjar.pay(input.trim(), {
        signer: wallet,
        amountUsdc: amountUsdc ? amountUsdc.trim() : undefined,
        wait: false,
      });
      setPayment(p);
      refreshBalance();
      poll(p.id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  function poll(id: string) {
    const started = Date.now();
    const tick = async () => {
      try {
        const p = await skyjar.getPayment(id);
        setPayment(p);
        if (p.state === "paid" || p.state === "refunded" || p.state === "failed" || Date.now() - started > 150_000) {
          setBusy(null);
          refreshBalance();
          return;
        }
      } catch {
        /* transient */
      }
      setTimeout(tick, 1500);
    };
    setTimeout(tick, 1200);
  }

  const st = payment?.state;
  const steps = payment
    ? [
        {
          key: "lock",
          label: `USDC + bond locked on Stellar (${payment.amount} USDC)`,
          state: (st === "locked" || st === "paying" || st === "paid" ? "done" : st === "refunded" || st === "failed" ? "failed" : "doing") as "todo" | "doing" | "done" | "failed",
        },
        {
          key: "lightning",
          label: "Provider pays the Lightning invoice",
          state: (st === "paid" ? "done" : st === "refunded" || st === "failed" ? "failed" : st === "paying" ? "doing" : "todo") as "todo" | "doing" | "done" | "failed",
        },
        {
          key: "claim",
          label: "Preimage revealed → provider claims USDC + bond",
          state: (st === "paid" ? "done" : "todo") as "todo" | "doing" | "done" | "failed",
        },
      ]
    : [];

  return (
    <div className="stack">
      <Card>
        <Label>Pay anything on Lightning</Label>
        <h2 className="title">Paste it. We handle the rest.</h2>
        <p className="sub">
          A Lightning invoice, a Lightning address, a Cash App <span className="mono">$cashtag</span>, or a Nigerian phone number for
          airtime. You pay in USDC on Stellar.
        </p>
        <div className="row">
          <input
            className="input grow"
            placeholder="lnbc…  ·  alice@wallet.example  ·  $cashtag  ·  0803…"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setResolved(null);
              setPayment(null);
              setError(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && input.trim() && getQuote()}
          />
          {NEEDS_AMOUNT.has(kind) && (
            <input
              className="input amount"
              placeholder="USDC"
              inputMode="decimal"
              value={amountUsdc}
              onChange={(e) => setAmountUsdc(e.target.value)}
            />
          )}
          <button className="btn btn-primary" disabled={!input.trim() || busy !== null} onClick={getQuote}>
            {busy === "quote" ? "Quoting…" : "Get quote"}
          </button>
        </div>
        <ErrorNote error={error} />

        {resolved && resolved.route === "stellar" && (
          <Note tone="warn">
            That&apos;s a Stellar address. Skyjar moves USDC <em>to</em> Lightning — to receive, ask them for a Skyjar payment link, or
            just send USDC directly.
          </Note>
        )}
        {resolved && resolved.route === "topup" && (
          <Note>
            That&apos;s a phone number.{" "}
            <button className="link" onClick={() => onTopup(input.replace(/[^\d+]/g, ""))}>
              Buy airtime for {input}
            </button>
          </Note>
        )}
        {resolved && resolved.route === "unsupported" && (
          <Note tone="warn">On-chain Bitcoin addresses aren&apos;t supported. Ask for a Lightning invoice instead.</Note>
        )}
      </Card>

      {quote && !payment && (
        <Card className="ticket">
          <div className="ticket-head">
            <Label>Quote</Label>
            <Pill tone="info">{Math.max(0, quote.expiresAt - Math.floor(Date.now() / 1000))}s left</Pill>
          </div>
          <div className="big-amount">
            {quote.total} <span className="unit">USDC</span>
          </div>
          <div className="breakdown">
            <div>
              <span>Invoice</span>
              <span className="mono">{quote.usdcBase} USDC</span>
            </div>
            <div>
              <span>Provider fee</span>
              <span className="mono">{quote.fee} USDC</span>
            </div>
            <div>
              <span>Provider bond (returned on success)</span>
              <span className="mono">{quote.bond} USDC</span>
            </div>
            <div>
              <span>Rate · 1 USDC =</span>
              <span className="mono">{(quote.rate / 1000).toFixed(0)} sats ({quote.rateSource})</span>
            </div>
          </div>
          <div className="perf" />
          <div className="row between">
            <span className="muted small">
              Paying from <span className="mono">{wallet.publicKey().slice(0, 6)}…{wallet.publicKey().slice(-4)}</span>
            </span>
            <button className="btn btn-primary btn-big" disabled={busy !== null} onClick={pay}>
              {busy === "pay" ? "Paying…" : `Pay ${quote.total} USDC`}
            </button>
          </div>
          {busy === "pay" && <Note tone="warn">Confirm in your wallet… this takes a few seconds on Stellar.</Note>}
        </Card>
      )}

      {payment && (
        <Card>
          <div className="row between">
            <Label>Payment</Label>
            <Pill tone={st === "paid" ? "good" : st === "refunded" || st === "failed" ? "bad" : "warn"}>{st}</Pill>
          </div>
          <Steps steps={steps} />
          {st === "paid" && (
            <Note tone="good">
              Paid. The provider&apos;s USDC and bond were claimed with the Lightning preimage. The invoice is settled on Lightning.
            </Note>
          )}
          {st === "refunded" && <Note tone="warn">The payment could not be completed. Your USDC was unlocked — nothing was spent.</Note>}
          <div className="txs">
            <TxLink hash={payment.txHash} label="Lock" />
            <TxLink hash={payment.claimTxHash} label="Claim" />
            <TxLink hash={payment.refundTxHash} label="Refund" />
            <span className="tx">
              <span className="tx-label">Hash</span>
              <span className="mono">{payment.paymentHash.slice(0, 16)}…</span>
              <Copy text={payment.paymentHash} />
            </span>
          </div>
          {payment.error && <ErrorNote error={payment.error} />}
        </Card>
      )}
    </div>
  );
}
