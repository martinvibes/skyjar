import { Skyjar } from "@skyjar/sdk";

/** Same origin in production (the API serves this app); localhost API in dev. */
export const API_URL: string = import.meta.env.VITE_SKYJAR_API_URL ?? (import.meta.env.DEV ? "http://localhost:8788" : "");

export const skyjar = new Skyjar({ apiUrl: API_URL || undefined });

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? `request failed (${res.status})`);
  return body as T;
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? data.message ?? `request failed (${res.status})`);
  return data as T;
}

export function explorerTx(hash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${hash}`;
}

export function short(s: string | undefined | null, head = 6, tail = 6): string {
  if (!s) return "";
  return s.length <= head + tail + 1 ? s : `${s.slice(0, head)}…${s.slice(-tail)}`;
}
