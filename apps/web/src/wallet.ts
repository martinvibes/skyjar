/**
 * Built-in browser test wallet. The secret key lives in this browser's
 * localStorage only; it is never sent to the API. Anyone can reset it.
 */
import { Keypair } from "@stellar/stellar-sdk";

const SECRET_KEY = "skyjar.wallet.secret";

export function loadWallet(): Keypair {
  const stored = localStorage.getItem(SECRET_KEY);
  if (stored) {
    try {
      return Keypair.fromSecret(stored);
    } catch {
      localStorage.removeItem(SECRET_KEY);
    }
  }
  const kp = Keypair.random();
  localStorage.setItem(SECRET_KEY, kp.secret());
  return kp;
}

export function resetWallet(): Keypair {
  localStorage.removeItem(SECRET_KEY);
  return loadWallet();
}

// ---- Payment link secrets (kept client-side; the server only sees hashes) ----

const LINKS_KEY = "skyjar.links";

export interface StoredLink {
  id: string;
  secret: string;
  amount: string;
  memo: string;
  createdAt: number;
}

export function loadLinks(): StoredLink[] {
  try {
    return JSON.parse(localStorage.getItem(LINKS_KEY) ?? "[]") as StoredLink[];
  } catch {
    return [];
  }
}

export function saveLink(link: StoredLink): void {
  const links = loadLinks().filter((l) => l.id !== link.id);
  links.unshift(link);
  localStorage.setItem(LINKS_KEY, JSON.stringify(links.slice(0, 50)));
}

export function findLink(id: string): StoredLink | undefined {
  return loadLinks().find((l) => l.id === id);
}
