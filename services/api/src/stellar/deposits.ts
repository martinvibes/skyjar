import { nativeToScVal, scValToNative, type rpc } from "@stellar/stellar-sdk";
import { fromStroops, type Deposit } from "@skyjar/sdk";
import type { Names } from "../people/names";
import type { DepositRow, Store } from "../store";
import type { Chain } from "./chain";

/** Every transfer of a token, by anyone to anyone. */
const TRANSFERS = [[nativeToScVal("transfer", { type: "symbol" }).toXdr("base64"), "*", "*", "*"]];
/** How many to read at once. Stellar answers within a second. */
const PAGE = 1_000;
/** How far to look back the first time: about a day, in ledgers of 5 seconds. */
const LOOK_BACK = 17_280;
/** The name of our bookmark in the store. */
const READER = "deposits";

/**
 * Notices USDC that people get from outside, such as from another wallet or an
 * exchange. Nobody tells us about it, so we read along with all transfers.
 */
export class Deposits {
  /** The last transfer we have read. */
  private cursor: string | null = null;

  constructor(
    private readonly store: Store,
    private readonly chain: Chain,
    private readonly names: Names,
  ) {}

  /** Read on, until there is nothing new. */
  async watch(): Promise<void> {
    this.cursor ??= await this.resume();
    const { server, deployment } = this.chain;
    const filters = [{ type: "contract" as const, contractIds: [deployment.token], topics: TRANSFERS }];
    for (let behind = true; behind; ) {
      const page = await server.getEvents({ filters, cursor: this.cursor, limit: PAGE });
      for (const event of page.events) this.keep(event);
      this.remember(page.cursor);
      behind = ledgerOf(page.cursor) < page.latestLedger;
    }
  }

  /** Where to start reading: at the bookmark, unless there is none or Stellar has forgotten that page. */
  private async resume(): Promise<string> {
    const { latestLedger, oldestLedger } = await this.chain.server.getHealth();
    const last = this.store.bookmarks.get(READER)?.cursor;
    if (last && ledgerOf(last) >= oldestLedger) return last;
    const isAnyoneHere = this.store.names.find("1 LIMIT 1").length > 0;
    return startOf(isAnyoneHere ? Math.max(latestLedger - LOOK_BACK, oldestLedger) : latestLedger);
  }

  private remember(cursor: string): void {
    if (cursor === this.cursor) return;
    const { bookmarks } = this.store;
    if (bookmarks.get(READER)) bookmarks.update(READER, { cursor });
    else bookmarks.insert({ reader: READER, cursor });
    this.cursor = cursor;
  }

  private keep({ id, topic, value, txHash, ledgerClosedAt }: rpc.Api.EventResponse): void {
    const [sender, receiver] = topic.slice(1, 3).map((part) => String(scValToNative(part))) as [string, string];
    const isGift = sender === this.chain.address;
    if (!isGift && !this.names.of(receiver)) return;
    // What the contract pays out, and what people here send each other, is in the activity already.
    if (sender === this.chain.deployment.contract || receiver === this.chain.deployment.contract) return;
    if (this.store.payments.find("lock_tx = ?", txHash).length > 0) return;
    if (this.store.deposits.get(id)) return;
    // Payments to an exchange carry the number of a customer next to the amount.
    const moved = scValToNative(value) as bigint | { amount: bigint };
    const amount = typeof moved === "bigint" ? moved : moved.amount;
    if (amount === 0n) return;
    this.store.deposits.insert({ id, receiver, sender, amount: String(amount), tx: txHash, created_at: Date.parse(ledgerClosedAt) });
  }
}

/** Events are numbered by where they are on Stellar: the ledger comes first, in the upper 32 bits. */
const ledgerOf = (cursor: string): number => Number(BigInt(cursor.split("-")[0]!) >> 32n);
const startOf = (ledger: number): string => `${String(BigInt(ledger) << 32n).padStart(19, "0")}-0000000000`;

export function showDeposit(row: DepositRow, provider: string): Deposit {
  return {
    type: "deposit",
    id: row.id,
    state: "settled",
    receiver: row.receiver,
    from: row.sender,
    amount: fromStroops(row.amount),
    gift: row.sender === provider,
    tx: row.tx,
    createdAt: row.created_at,
  };
}
