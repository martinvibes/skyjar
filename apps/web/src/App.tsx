import { useCallback, useEffect, useState } from "react";
import type { Keypair } from "@stellar/stellar-sdk";
import type { SkyjarConfig } from "@skyjar/sdk";
import { apiGet, apiPost, short, skyjar } from "./api";
import Airtime from "./screens/Airtime";
import CashOut from "./screens/CashOut";
import GetPaid from "./screens/GetPaid";
import Pay from "./screens/Pay";
import PayLink from "./screens/PayLink";
import { loadWallet, resetWallet } from "./wallet";

type Tab = "pay" | "getpaid" | "airtime" | "cashout";

const TABS: { id: Tab; label: string }[] = [
  { id: "pay", label: "Pay" },
  { id: "getpaid", label: "Get paid" },
  { id: "airtime", label: "Airtime" },
  { id: "cashout", label: "Cash out" },
];

export default function App() {
  const [wallet, setWallet] = useState<Keypair>(loadWallet);
  const [balance, setBalance] = useState<string | null>(null);
  const [config, setConfig] = useState<SkyjarConfig | null>(null);
  const [tab, setTab] = useState<Tab>("pay");
  const [path, setPath] = useState(location.pathname);
  const [airtimePhone, setAirtimePhone] = useState("");
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const refreshBalance = useCallback(async () => {
    try {
      const r = await apiGet<{ usdc: string }>(`/v1/wallet/${wallet.publicKey()}`);
      setBalance(r.usdc);
    } catch {
      setBalance(null);
    }
  }, [wallet]);

  useEffect(() => {
    skyjar
      .config()
      .then(setConfig)
      .catch(() => undefined);
    const onPop = () => setPath(location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    refreshBalance();
    const t = setInterval(refreshBalance, 8000);
    return () => clearInterval(t);
  }, [refreshBalance]);

  const navigate = useCallback((to: string) => {
    history.pushState({}, "", to);
    setPath(to);
    if (to === "/") setTab("pay");
  }, []);

  async function faucet() {
    setFaucetBusy(true);
    setBanner(null);
    try {
      const r = await apiPost<{ usdc: string; txHash: string }>("/v1/sandbox/faucet", { address: wallet.publicKey(), usdc: "100" });
      setBanner(`Minted ${r.usdc} test USDC → ${short(r.txHash, 8, 8)}`);
      await refreshBalance();
    } catch (e) {
      setBanner((e as Error).message);
    } finally {
      setFaucetBusy(false);
    }
  }

  const linkMatch = /^\/pay\/([A-Za-z0-9_]+)$/.exec(path);
  const address = wallet.publicKey();

  return (
    <div className="app">
      <header className="top">
        <button className="brand" onClick={() => navigate("/")}>
          <span className="brand-mark" />
          <span>
            <span className="brand-name">Skyjar</span>
            <span className="brand-tag">the fourth rail · USDC ⇄ Lightning</span>
          </span>
        </button>
        {!linkMatch && (
          <nav className="tabs">
            {TABS.map((t) => (
              <button key={t.id} className={`tab ${tab === t.id ? "tab-on" : ""}`} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
        )}
        <div className="wallet-chip" title={address}>
          <div className="wallet-meta">
            <span className="mono wallet-addr">{short(address, 5, 5)}</span>
            <span className="wallet-bal">{balance === null ? "—" : `${balance} USDC`}</span>
          </div>
          <button className="btn btn-small btn-ghost" disabled={faucetBusy} onClick={faucet} title="Mint 100 test USDC on testnet">
            {faucetBusy ? "…" : "+ Test USDC"}
          </button>
          <button
            className="btn btn-small btn-ghost"
            title="Generate a new browser wallet"
            onClick={() => {
              if (confirm("Replace this browser wallet with a new one? Your old key will be gone.")) setWallet(resetWallet());
            }}
          >
            ↻
          </button>
        </div>
      </header>

      {banner && (
        <div className="banner" onClick={() => setBanner(null)}>
          {banner}
        </div>
      )}

      <main className="main">
        {linkMatch ? (
          <PayLink id={linkMatch[1]} wallet={wallet} refreshBalance={refreshBalance} navigate={navigate} />
        ) : tab === "pay" ? (
          <Pay
            wallet={wallet}
            refreshBalance={refreshBalance}
            onTopup={(phone) => {
              setAirtimePhone(phone);
              setTab("airtime");
            }}
          />
        ) : tab === "getpaid" ? (
          <GetPaid wallet={wallet} config={config} refreshBalance={refreshBalance} navigate={navigate} />
        ) : tab === "airtime" ? (
          <Airtime initialPhone={airtimePhone} />
        ) : (
          <CashOut />
        )}
      </main>

      <footer className="foot">
        <span>
          Contract <span className="mono">{config ? short(config.contractId, 6, 6) : "…"}</span> on Stellar testnet
        </span>
        <span>
          Built-in wallet is a test wallet kept in this browser only. Keys never leave it.
        </span>
      </footer>
    </div>
  );
}
