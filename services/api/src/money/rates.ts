import { unavailable } from "../errors";

const MSAT_PER_BTC = 100_000_000_000;
const FRESH_MS = 30_000;
/** How long the last good price may be used when nobody answers. */
const STALE_MS = 5 * 60_000;
/** Prices further apart than this mean one of them is wrong. */
const MAX_SPREAD = 0.01;

const BTC_USD: Record<string, (json: any) => unknown> = {
  "https://api.coinbase.com/v2/prices/BTC-USD/spot": (json) => json.data.amount,
  "https://api.kraken.com/0/public/Ticker?pair=XBTUSD": (json) => json.result.XXBTZUSD.c[0],
  "https://www.bitstamp.net/api/v2/ticker/btcusd/": (json) => json.last,
};
const USD_NGN: Record<string, (json: any) => unknown> = {
  "https://open.er-api.com/v6/latest/USD": (json) => json.rates.NGN,
};

/** Prices, with one USDC counted as one dollar. */
export class Rates {
  private readonly bitcoin: Price;
  private readonly naira: Price;

  constructor(fixed: { btcUsd?: number; ngnPerUsd?: number } = {}) {
    this.bitcoin = new Price("bitcoin", BTC_USD, { fixed: fixed.btcUsd, needed: 2, freshMs: FRESH_MS });
    this.naira = new Price("the naira", USD_NGN, { fixed: fixed.ngnPerUsd, needed: 1, freshMs: 60 * 60_000 });
  }

  /** Thousandths of a satoshi that one USDC buys. */
  async msatPerUsdc(): Promise<bigint> {
    return BigInt(Math.round(MSAT_PER_BTC / (await this.bitcoin.now())));
  }

  /** Naira that one USDC buys, in whole naira. */
  async ngnPerUsdc(): Promise<bigint> {
    return BigInt(Math.floor(await this.naira.now()));
  }
}

class Price {
  private last: { value: number; at: number } | null = null;
  private asking: Promise<number> | null = null;

  constructor(
    private readonly what: string,
    private readonly sources: Record<string, (json: any) => unknown>,
    private readonly rules: { fixed?: number; needed: number; freshMs: number },
  ) {}

  async now(): Promise<number> {
    if (this.rules.fixed) return this.rules.fixed;
    const age = this.last ? Date.now() - this.last.at : Infinity;
    if (this.last && age < this.rules.freshMs) return this.last.value;
    // Everyone who asks meanwhile gets the same answer.
    this.asking ??= this.ask().finally(() => (this.asking = null));
    try {
      return await this.asking;
    } catch (error) {
      if (this.last && age < this.rules.freshMs + STALE_MS) return this.last.value;
      console.error(`rates: ${error instanceof Error ? error.message : error}`);
      throw unavailable(`The price of ${this.what} is not available right now. Try again in a minute.`);
    }
  }

  private async ask(): Promise<number> {
    const answers = await Promise.allSettled(Object.entries(this.sources).map(([url, read]) => fetchPrice(url, read)));
    const values = answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value] : []));
    const value = agree(values, this.rules.needed);
    this.last = { value, at: Date.now() };
    return value;
  }
}

/** The middle price, if enough of them are close to it. */
export function agree(values: number[], needed: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)];
  if (middle === undefined) throw new Error("no price source answered");
  const close = sorted.filter((value) => Math.abs(value - middle) / middle <= MAX_SPREAD);
  if (close.length < needed) throw new Error(`price sources disagree or are missing: ${sorted.join(", ")}`);
  return middle;
}

async function fetchPrice(url: string, read: (json: any) => unknown): Promise<number> {
  const reply = await fetch(url, { signal: AbortSignal.timeout(5_000) });
  const value = Number(read(await reply.json()));
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${url} gave no price`);
  return value;
}
