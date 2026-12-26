import { useCallback, useEffect, useState } from "react";
import type { Keypair } from "@stellar/stellar-sdk";
import type { ClaimableLink, PaymentLink, SkyjarConfig } from "@skyjar/sdk";
import { skyjar } from "../api";
import { Card, Copy, ErrorNote, Label, Note, Pill } from "../ui";
import { loadLinks, saveLink, type StoredLink } from "../wallet";

interface Props {
  wallet: Keypair;
  config: SkyjarConfig | null;
  refreshBalance: () => void;
  navigate: (to: string) => void;
}

interface LiveLink extends StoredLink {
  remote?: PaymentLink;
}

const STATE_TONE: Record<string, "neutral" | "good" | "warn" | "bad" | "info"> = {
  awaiting_invoice: "neutral",
  awaiting_payment: "warn",
  locked: "info",
  claimed: "good",
  expired: "bad",
};

export default function GetPaid({ wallet, config, refreshBalance, navigate }: Props) {
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<ClaimableLink | null>(null);
  const [links, setLinks] = useState<LiveLink[]>(() => loadLinks().map((l) => ({ ...l })));
  const [claiming, setClaiming] = useState<string | null>(null);

  const refreshLinks = useCallback(async () => {
    const local = loadLinks();
    const live = await Promise.all(
      local.map(async (l): Promise<LiveLink> => {
        try {
          return { ...l, remote: await skyjar.getRequest(l.id) };
        } catch {
          return { ...l };
        }
      }),
    );
    setLinks(live);
  }, []);

  useEffect(() => {
    refreshLinks();
    const t = setInterval(refreshLinks, 3000);
    return () => clearInterval(t);
  }, [refreshLinks]);

  async function createLink() {
    setError(null);
    setBusy(true);
    try {
      const link = await skyjar.createLink({ signer: wallet, amountUsdc: amount.trim(), memo: memo.trim() || undefined });
      saveLink({ id: link.id, secret: link.secret, amount: link.amount, memo: link.memo, createdAt: link.createdAt });
      setCreated(link);
      setAmount("");
      setMemo("");
      refreshLinks();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function claim(l: LiveLink) {
    setClaiming(l.id);
    setError(null);
    try {
      await skyjar.claimLink(l.id, l.secret);
      refreshBalance();
      await refreshLinks();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setClaiming(null);
    }
  }

  const address = `${wallet.publicKey()}@${config?.domain ?? "localhost"}`;
  const shareUrl = (id: string) => `${location.origin}/pay/${id}`;

  return (
    <div className="stack">
      <Card>
        <Label>Instant · your Lightning address</Label>
        <h2 className="title">Get paid from any Lightning wallet.</h2>
        <p className="sub">
          Works from Cash App, Strike, Phoenix, Wallet of Satoshi — anywhere you can send to a Lightning address. The sats are
          converted and delivered to your Stellar account from the provider&apos;s deposit.
        </p>
        <div className="address-box">
          <span className="mono addr">{address}</span>
          <Copy text={address} />
        </div>
        <Note>
          The provider commits to your terms <span className="mono">skyjar:v1:&lt;you&gt;:&lt;rate&gt;</span> in the invoice&apos;s
          description hash. If it ever collects your payment and doesn&apos;t deliver, <em>anyone</em> holding the receipt can call{" "}
          <span className="mono">claim_unpaid</span> and take what you&apos;re owed plus a 10% bonus out of the provider&apos;s
          deposit.
        </Note>
      </Card>

      <Card>
        <Label>Locked · payment link</Label>
        <h3 className="title-sm">Ask for a specific amount.</h3>
        <p className="sub">
          Your payer can pay with USDC on Stellar (hashlock escrow) or from any Lightning wallet (the provider locks USDC the
          moment the held invoice is paid). Either way you claim it with a secret that never leaves this browser.
        </p>
        <div className="row">
          <input className="input amount" placeholder="USDC" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input className="input grow" placeholder="What's it for? (optional)" value={memo} maxLength={140} onChange={(e) => setMemo(e.target.value)} />
          <button className="btn btn-primary" disabled={busy || !amount.trim()} onClick={createLink}>
            {busy ? "Creating…" : "Create link"}
          </button>
        </div>
        <ErrorNote error={error} />
        {created && (
          <div className="created">
            <div className="row between">
              <span className="mono link-url">{shareUrl(created.id)}</span>
              <div className="row">
                <Copy text={shareUrl(created.id)} label="Copy link" />
                <button className="btn btn-ghost btn-small" onClick={() => navigate(`/pay/${created.id}`)}>
                  Open
                </button>
              </div>
            </div>
            <div className="small muted">
              Send this link to your payer. It opens a hosted page that pays your invoice with their USDC.
            </div>
          </div>
        )}
      </Card>

      {links.length > 0 && (
        <Card>
          <Label>Your links</Label>
          <div className="list">
            {links.map((l) => {
              const state = l.remote?.state ?? "…";
              return (
                <div className="list-row" key={l.id}>
                  <div>
                    <div className="mono">{l.amount} USDC</div>
                    <div className="small muted">{l.memo || "no memo"}</div>
                  </div>
                  <div className="row">
                    <Pill tone={STATE_TONE[state] ?? "neutral"}>{state}</Pill>
                    {l.remote?.state === "locked" && (
                      <button className="btn btn-primary btn-small" disabled={claiming === l.id} onClick={() => claim(l)}>
                        {claiming === l.id ? "Claiming…" : "Claim USDC"}
                      </button>
                    )}
                    <button className="btn btn-ghost btn-small" onClick={() => navigate(`/pay/${l.id}`)}>
                      Open
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
