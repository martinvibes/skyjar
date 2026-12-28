// SPDX-License-Identifier: Apache-2.0

"use client";

import { PrivyProvider, usePrivy, type PrivyClientConfig } from "@privy-io/react-auth";
import { useCreateWallet, useExportWallet, useSignRawHash } from "@privy-io/react-auth/extended-chains";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fromHex, hashSigner, toHex } from "@skyjar/sdk";
import { hueOf } from "@/lib/places";
import type { Identity } from "@/lib/session/identity";
import { DEPLOYMENT } from "@/lib/skyjar";

/** Signing in with Privy, as the session sees it. */
export type Privy = {
  ready: boolean;
  /** Set once someone is logged in and their Stellar wallet exists. */
  identity: Identity | null;
  problem: string | null;
  /** Opens Privy's window, or makes the wallet if only that is missing. */
  login: () => void;
  logout: () => Promise<void>;
  /** Shows the private key in Privy's own window. This site never sees it. */
  exportKey: () => Promise<void>;
};

/** Which ways in there are is set in Privy's dashboard, all but one: Solana
 *  wallets need more of Solana's code than this page should carry. */
const CONFIG: PrivyClientConfig = {
  appearance: { theme: "dark", accentColor: hueOf("you") as `#${string}`, walletChainType: "ethereum-only" },
  externalWallets: { solana: { connectors: { onMount: () => {}, onUnmount: () => {}, get: () => [] } } },
};

/** Privy sits beside the app, not around it, so the app does not wait for its
 *  code to load. Whatever changes here is handed to the session. */
export default function PrivyDoor({ appId, onChange }: { appId: string; onChange: (privy: Privy) => void }) {
  return (
    <PrivyProvider appId={appId} config={CONFIG}>
      <ThroughPrivy onChange={onChange} />
    </PrivyProvider>
  );
}

/** Privy's login, and the Stellar wallet it keeps for whoever logged in. */
function ThroughPrivy({ onChange }: { onChange: (privy: Privy) => void }) {
  const { ready, authenticated, user, login, logout } = usePrivy();
  const { createWallet } = useCreateWallet();
  const { signRawHash } = useSignRawHash();
  const { exportWallet } = useExportWallet();
  const [problem, setProblem] = useState<string | null>(null);
  const creating = useRef(false);

  // Privy hands out new functions on every render. The session needs ones that
  // stay, and a wallet that could not be made must not be tried again each time.
  const now = useRef({ login, logout, createWallet, signRawHash, exportWallet });
  now.current = { login, logout, createWallet, signRawHash, exportWallet };

  // A login may also carry an Ethereum or Solana wallet. Only the Stellar one signs here.
  const wallet = authenticated
    ? user?.linkedAccounts.find((linked) => linked.type === "wallet" && (linked.chainType as string) === "stellar")
    : undefined;
  const address = wallet?.type === "wallet" ? wallet.address : null;

  const makeWallet = useCallback(() => {
    if (creating.current) return;
    creating.current = true;
    setProblem(null);
    now.current
      .createWallet({ chainType: "stellar" })
      .catch((error: unknown) => {
        console.error("Privy could not make a Stellar wallet.", error);
        setProblem("It let you in, but could not make your wallet. Try again.");
      })
      .finally(() => {
        creating.current = false;
      });
  }, []);

  const lacksWallet = ready && authenticated && user !== null && !address;
  useEffect(() => {
    if (lacksWallet) makeWallet();
  }, [lacksWallet, makeWallet]);

  const identity = useMemo<Identity | null>(() => {
    if (!address) return null;
    const sign = async (hash: Uint8Array) => {
      const { signature } = await now.current.signRawHash({ address, chainType: "stellar", hash: `0x${toHex(hash)}` });
      return fromHex(signature.replace(/^0x/, ""));
    };
    return { via: "privy", keeper: "Privy", signer: hashSigner(address, DEPLOYMENT.networkPassphrase, sign) };
  }, [address]);

  useEffect(() => {
    onChange({
      ready,
      identity,
      problem,
      login: () => (lacksWallet ? makeWallet() : now.current.login()),
      logout: () => now.current.logout(),
      exportKey: () => now.current.exportWallet({ address: identity?.signer.address ?? "" }),
    });
  }, [ready, identity, problem, lacksWallet, makeWallet, onChange]);

  return null;
}
