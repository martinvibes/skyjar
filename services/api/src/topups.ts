/**
 * Airtime and data. In sandbox mode the order is simulated: a record is
 * returned marked `simulated: true` and no airtime is actually sent. The
 * contract's order()/settle_order()/refund_order() path is the on-chain
 * version of this flow; see docs/ARCHITECTURE.md.
 */
import { config } from "./config";
import { newId, db, addEvent, type TopupRecord } from "./store";

const NIGERIAN_MNOS: Record<string, string> = {
  "0803": "MTN", "0806": "MTN", "0703": "MTN", "0706": "MTN", "0813": "MTN", "0816": "MTN", "0810": "MTN", "0814": "MTN", "0903": "MTN", "0906": "MTN", "0913": "MTN", "0916": "MTN",
  "0805": "Glo", "0807": "Glo", "0705": "Glo", "0815": "Glo", "0811": "Glo", "0905": "Glo",
  "0802": "Airtel", "0808": "Airtel", "0708": "Airtel", "0812": "Airtel", "0701": "Airtel", "0902": "Airtel", "0901": "Airtel", "0904": "Airtel", "0907": "Airtel",
  "0809": "9mobile", "0817": "9mobile", "0818": "9mobile", "0908": "9mobile", "0909": "9mobile",
};

export function detectNetwork(e164: string): string | null {
  if (!e164.startsWith("+234")) return null;
  const local = `0${e164.slice(4)}`;
  return NIGERIAN_MNOS[local.slice(0, 4)] ?? null;
}

export interface TopupResult {
  record: TopupRecord;
  usdc: string;
  rateNgnPerUsd: number;
}

export function buyAirtime(phone: string, e164: string, amountNgn: number): TopupResult {
  if (config.topup.mode === "off") throw new Error("top-ups are disabled");
  const network = detectNetwork(e164);
  if (!network) throw new Error("only Nigerian mobile numbers are supported in sandbox mode");
  if (!Number.isFinite(amountNgn) || amountNgn < 50 || amountNgn > 50_000) throw new Error("amount must be between 50 and 50,000 NGN");
  const rateNgnPerUsd = Number(process.env.SKYJAR_NGN_PER_USD ?? 1600);
  const usdcStroops = (BigInt(Math.round(amountNgn * 1e7)) + BigInt(rateNgnPerUsd) - 1n) / BigInt(rateNgnPerUsd);
  const record: TopupRecord = {
    id: newId("top"),
    phone,
    network,
    ngn: amountNgn,
    simulated: config.topup.mode === "sandbox",
    status: "SUCCESSFUL",
    reference: newId("sim"),
    createdAt: Math.floor(Date.now() / 1000),
  };
  db.topups.put(record);
  addEvent("topup.simulated", record.id, `${network} ${amountNgn} NGN`);
  return { record, usdc: `${usdcStroops}`, rateNgnPerUsd };
}
