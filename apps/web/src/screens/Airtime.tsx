import { useState } from "react";
import type { Topup } from "@skyjar/sdk";
import { skyjar } from "../api";
import { Card, ErrorNote, Label, Note, Pill } from "../ui";

interface Props {
  initialPhone?: string;
}

const PRESETS = [100, 200, 500, 1000, 2000];

export default function Airtime({ initialPhone = "" }: Props) {
  const [phone, setPhone] = useState(initialPhone);
  const [ngn, setNgn] = useState(500);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Topup | null>(null);

  async function buy() {
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      setResult(await skyjar.topUp({ phone: phone.trim(), amountNgn: ngn }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <Card>
        <Label>Orders · airtime</Label>
        <h2 className="title">Top up a Nigerian phone from USDC.</h2>
        <p className="sub">
          MTN, Glo, Airtel and 9mobile numbers. The number&apos;s network is detected from the prefix; the order settles through
          the contract&apos;s <span className="mono">order()</span> → <span className="mono">settle_order()</span> path so the seller
          only gets paid when the airtime is delivered.
        </p>
        <div className="row">
          <input
            className="input grow"
            placeholder="0803 123 4567"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <div className="chips">
          {PRESETS.map((p) => (
            <button key={p} className={`chip ${ngn === p ? "chip-on" : ""}`} onClick={() => setNgn(p)}>
              ₦{p.toLocaleString()}
            </button>
          ))}
        </div>
        <div className="row between">
          <span className="muted small">Sandbox mode: this simulates the purchase and sends no airtime.</span>
          <button className="btn btn-primary" disabled={busy || !phone.trim()} onClick={buy}>
            {busy ? "Ordering…" : `Buy ₦${ngn.toLocaleString()} airtime`}
          </button>
        </div>
        <ErrorNote error={error} />
      </Card>

      {result && (
        <Card>
          <div className="row between">
            <Label>Receipt</Label>
            <Pill tone={result.simulated ? "warn" : "good"}>{result.simulated ? "simulated" : result.status}</Pill>
          </div>
          <div className="breakdown">
            <div>
              <span>Phone</span>
              <span className="mono">{result.phone}</span>
            </div>
            <div>
              <span>Network</span>
              <span className="mono">{result.network}</span>
            </div>
            <div>
              <span>Amount</span>
              <span className="mono">₦{result.ngn.toLocaleString()}</span>
            </div>
            <div>
              <span>Price</span>
              <span className="mono">{result.usdc} USDC</span>
            </div>
            <div>
              <span>Reference</span>
              <span className="mono">{result.reference}</span>
            </div>
          </div>
          {result.simulated && <Note tone="warn">Sandbox: no airtime was sent and no USDC moved.</Note>}
        </Card>
      )}
    </div>
  );
}
