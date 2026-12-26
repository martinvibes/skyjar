import { useCallback, useEffect, useState } from "react";
import type { Keypair } from "@stellar/stellar-sdk";
import type { PaymentLink } from "@skyjar/sdk";
import { short, skyjar } from "../api";
import { Card, Copy, ErrorNote, Label, Note, Pill, Steps, TxLink } from "../ui";

interface Props {
  id: string;
  wallet: Keypair;
  refreshBalance: () => void;
  navigate: (to: string) => void;
}

/** Hosted click-to-pay page: a payment link opened by the payer. */
export default function PayLink({ id, wallet, refreshBalance, navigate }: Props) {
  const [req, setReq] = useState<PaymentLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setReq(await skyjar.getRequest(id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [load]);

  async function payWithUsdc() {
    setError(null);
    setBusy(true);
    try {
      const r = await skyjar.escrowLink(id, { signer: wallet });
      setReq(r);
      refreshBalance();
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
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

  const state = req.state;
  const settled = state === "claimed";
  const locked = state === "locked";

  return (
    <div className="stack">
      <Card className="ticket">
        <div className="ticket-head">
          <Label>Payment request</Label>
          <Pill tone={settled ? "good" : locked ? "info" : state === "expired" ? "bad" : "warn"}>{state.replace("_", " ")}</Pill>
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

      {settled && (
        <Card>
          <Note tone="good">Claimed. The receiver has their USDC on Stellar — the secret they revealed proves it.</Note>
          <div className="txs">
            <TxLink hash={req.lockTxHash} label="Lock" />
            <TxLink hash={req.claimTxHash} label="Claim" />
          </div>
        </Card>
      )}

      {locked && !settled && (
        <Card>
          <Note tone="good">
            Paid. {req.amount} USDC is locked on Stellar for the receiver, who claims it with their secret. If they never claim, it
            returns to the payer after the deadline.
          </Note>
          <Steps
            steps={[
              { key: "lock", label: `USDC locked (${req.paidVia === "escrow" ? "escrow" : "provider lock"})`, state: "done" },
              { key: "claim", label: "Receiver claims with their secret", state: "doing" },
            ]}
          />
          <div className="txs">
            <TxLink hash={req.lockTxHash} label="Lock" />
          </div>
        </Card>
      )}

      {!settled && !locked && state !== "expired" && (
        <Card>
          <Label>Pay with USDC on Stellar</Label>
          <p className="sub">
            Your USDC goes into a hashlock escrow. The receiver can only take it by revealing their secret; if they don&apos;t, it
            comes back to you after the deadline.
          </p>
          <div className="row between">
            <span className="muted small">
              Paying from <span className="mono">{short(wallet.publicKey(), 6, 4)}</span>
            </span>
            <button className="btn btn-primary btn-big" disabled={busy || !req.paymentHash} onClick={payWithUsdc}>
              {busy ? "Locking…" : `Pay ${req.amount} USDC`}
            </button>
          </div>
          <ErrorNote error={error} />
        </Card>
      )}

      {!settled && req.invoice && state !== "expired" && (
        <Card>
          <Label>Or pay from any Lightning wallet</Label>
          <p className="sub">
            Cash App, Strike, Phoenix — scan or paste this invoice. The provider holds it until the receiver&apos;s USDC is locked,
            then settles it with the receiver&apos;s secret.
          </p>
          <div className="mono invoice-box">{req.invoice}</div>
          <div className="row">
            <Copy text={req.invoice} label="Copy invoice" />
          </div>
        </Card>
      )}

      <button className="btn btn-ghost" onClick={() => navigate("/")}>
        ← Back to Skyjar
      </button>
    </div>
  );
}
