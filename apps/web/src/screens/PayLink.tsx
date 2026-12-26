import { useCallback, useEffect, useState } from "react";
import type { Keypair } from "@stellar/stellar-sdk";
import type { Payment, PaymentLink, Quote } from "@skyjar/sdk";
import { short, skyjar } from "../api";
import { Card, ErrorNote, Label, Note, Pill, Steps, TxLink } from "../ui";

interface Props {
  id: string;
  wallet: Keypair;
  refreshBalance: () => void;
  navigate: (to: string) => void;
}

/** Hosted click-to-pay page: a payment link opened by the payer. */
export default function PayLink({ id, wallet, refreshBalance, navigate }: Props) {
  const [req, setReq] = useState<PaymentLink | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"quote" | "pay" | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await skyjar.getRequest(id);
      setReq(r);
      if (r.invoice && !quote) {
        try {
          setQuote(await skyjar.quote(r.invoice));
        } catch {
          /* invoice may have expired */
        }
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id, quote]);

  useEffect(() => {
    load();
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [load]);

  async function pay() {
    if (!req?.invoice) return;
    setError(null);
    setBusy("pay");
    try {
      const p = await skyjar.pay(req.invoice, { signer: wallet, wait: false });
      setPayment(p);
      refreshBalance();
      const started = Date.now();
      const tick = async () => {
        const next = await skyjar.getPayment(p.id);
        setPayment(next);
        if (["paid", "refunded", "failed"].includes(next.state) || Date.now() - started > 150_000) {
          setBusy(null);
          refreshBalance();
          load();
          return;
        }
        setTimeout(tick, 1500);
      };
      setTimeout(tick, 1200);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  if (error && !req) {
    return (
      <Card>
        <Label>Payment link</Label>
        <ErrorNote error={error} />
        <button className="btn btn-ghost" onClick={() => navigate("/")}>
          Back to Skyjar
        </button>
      </Card>
    );
  }
  if (!req) {
    return (
      <Card>
        <Label>Payment link</Label>
        <p className="sub">Loading…</p>
      </Card>
    );
  }

  const st = payment?.state;
  const paidToLightning = st === "paid";
  const stateName: string = req.state;

  return (
    <div className="stack">
      <Card className="ticket">
        <div className="ticket-head">
          <Label>Payment request</Label>
          <Pill tone={req.state === "claimed" ? "good" : req.state === "locked" ? "info" : "warn"}>{req.state.replace("_", " ")}</Pill>
        </div>
        <div className="big-amount">
          {req.amount} <span className="unit">USDC</span>
        </div>
        {req.memo && <p className="sub">“{req.memo}”</p>}
        <div className="breakdown">
          <div>
            <span>To</span>
            <span className="mono">{short(req.receiver, 8, 8)}</span>
          </div>
          <div>
            <span>Link</span>
            <span className="mono">{req.id}</span>
          </div>
        </div>
      </Card>

      {req.state === "claimed" && (
        <Card>
          <Note tone="good">This link has been claimed. The receiver has their USDC on Stellar.</Note>
        </Card>
      )}

      {req.state !== "claimed" && req.state !== "expired" && (
        <Card>
          <Label>Pay over Lightning</Label>
          {!req.invoice && <p className="sub">Waiting for the receiver to finish creating this link…</p>}
          {req.invoice && (
            <>
              <div className="mono invoice-box">{req.invoice}</div>
              {quote && (
                <div className="breakdown">
                  <div>
                    <span>You pay</span>
                    <span className="mono">{quote.total} USDC</span>
                  </div>
                  <div>
                    <span>Invoice</span>
                    <span className="mono">{quote.usdcBase} USDC</span>
                  </div>
                  <div>
                    <span>Fee</span>
                    <span className="mono">{quote.fee} USDC</span>
                  </div>
                </div>
              )}
              {!payment && (
                <button className="btn btn-primary btn-big" disabled={busy !== null || !quote} onClick={pay}>
                  {busy === "pay" ? "Paying…" : quote ? `Pay ${quote.total} USDC` : "Preparing quote…"}
                </button>
              )}
              {payment && (
                <>
                  <Steps
                    steps={[
                      {
                        key: "lock",
                        label: "USDC + bond locked on Stellar",
                        state: st === "paid" || st === "paying" ? "done" : st === "refunded" || st === "failed" ? "failed" : "doing",
                      },
                      {
                        key: "ln",
                        label: "Held Lightning invoice paid",
                        state: st === "paid" ? "done" : st === "refunded" || st === "failed" ? "failed" : st === "paying" ? "doing" : "todo",
                      },
                      {
                        key: "claim",
                        label: "Receiver claims the locked USDC",
                        state: stateName === "claimed" ? "done" : "todo",
                      },
                    ]}
                  />
                  {paidToLightning && stateName !== "claimed" && (
                    <Note tone="good">
                      Payment sent. The receiver&apos;s {req.amount} USDC is locked on Stellar and waiting for them to claim — if they
                      never do, the payment returns to you when the invoice expires.
                    </Note>
                  )}
                  <div className="txs">
                    <TxLink hash={payment.txHash} label="Lock" />
                    <TxLink hash={payment.claimTxHash} label="Claim" />
                    <TxLink hash={req.lockTxHash} label="Receiver lock" />
                    <TxLink hash={req.claimTxHash} label="Receiver claim" />
                  </div>
                  {payment.error && <ErrorNote error={payment.error} />}
                </>
              )}
              <ErrorNote error={error} />
            </>
          )}
        </Card>
      )}

      <button className="btn btn-ghost" onClick={() => navigate("/")}>
        ← Back to Skyjar
      </button>
    </div>
  );
}
