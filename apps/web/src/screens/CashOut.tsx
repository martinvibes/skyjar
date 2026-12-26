import { useEffect, useState } from "react";
import type { CashoutOptions } from "@skyjar/sdk";
import { skyjar } from "../api";
import { Card, ErrorNote, Label, Note, Pill } from "../ui";

export default function CashOut() {
  const [options, setOptions] = useState<CashoutOptions | null>(null);
  const [amount, setAmount] = useState("20");
  const [currency, setCurrency] = useState("NGN");
  const [name, setName] = useState("");
  const [account, setAccount] = useState("");
  const [institution, setInstitution] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    skyjar
      .cashoutOptions()
      .then(setOptions)
      .catch((e) => setError((e as Error).message));
  }, []);

  async function preview() {
    setError(null);
    setMessage(null);
    try {
      const res = await skyjar.cashout({ amountUsdc: amount, currency, beneficiary: { name, account, institution } });
      setMessage(res.message);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }

  return (
    <div className="stack">
      <Card>
        <div className="row between">
          <Label>Off-ramp · Paycrest</Label>
          <Pill tone="warn">in the works</Pill>
        </div>
        <h2 className="title">Cash out to your bank or mobile money.</h2>
        <p className="sub">
          Skyjar is integrating <a href="https://www.paycrest.io/" target="_blank" rel="noreferrer">Paycrest</a> so USDC on Stellar
          can land as naira — or cedis, shillings, francs, rupees — in a local account. The corridor list below is live from the API;
          the transfer itself is not enabled in this build.
        </p>
        <div className="corridors">
          {(options?.corridors ?? []).map((c) => (
            <div className="corridor" key={c.currency}>
              <div className="corridor-code">{c.currency}</div>
              <div className="small muted">{c.country}</div>
              <div className="small muted">{c.methods.map((m) => m.replace("_", " ")).join(" · ")}</div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="dim">
        <Label>Preview the request</Label>
        <div className="row wrap">
          <input className="input amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="USDC" />
          <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {(options?.corridors ?? []).map((c) => (
              <option key={c.currency} value={c.currency}>
                {c.currency}
              </option>
            ))}
          </select>
          <input className="input grow" placeholder="Account name" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input grow" placeholder="Account number" value={account} onChange={(e) => setAccount(e.target.value)} />
          <input className="input grow" placeholder="Bank / mobile money" value={institution} onChange={(e) => setInstitution(e.target.value)} />
        </div>
        <div className="row between">
          <span className="muted small">Nothing is sent to a bank. The API answers 501 with a planned status.</span>
          <button className="btn btn-ghost" disabled={!amount || !currency} onClick={preview}>
            Preview request
          </button>
        </div>
        <ErrorNote error={error} />
        {message && <Note tone="warn">{message}</Note>}
      </Card>
    </div>
  );
}
