import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { IncomingState, PaymentKind, PaymentState } from "@skyjar/sdk";

/**
 * Amounts are stroops, written as text because they can outgrow a JavaScript
 * number. Times are Unix milliseconds, except `deadline` and `expires_at`,
 * which are Unix seconds because the contract and Lightning use seconds.
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS made_for (contract TEXT NOT NULL) STRICT;

  CREATE TABLE IF NOT EXISTS names (
    name       TEXT PRIMARY KEY,
    address    TEXT NOT NULL,
    chosen_at  INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS names_by_address ON names (address, chosen_at);

  CREATE TABLE IF NOT EXISTS links (
    id         TEXT PRIMARY KEY,
    owner      TEXT NOT NULL,
    title      TEXT NOT NULL,
    usdc       TEXT,
    once       INTEGER NOT NULL,
    closed     INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS links_by_owner ON links (owner, created_at);

  CREATE TABLE IF NOT EXISTS payments (
    id          TEXT PRIMARY KEY,
    kind        TEXT NOT NULL,
    state       TEXT NOT NULL,
    payer       TEXT NOT NULL,
    recipient   TEXT NOT NULL,
    receiver    TEXT,
    link_id     TEXT,
    amount      TEXT NOT NULL,
    fee         TEXT NOT NULL,
    bond        TEXT NOT NULL,
    deadline    INTEGER NOT NULL,
    invoice     TEXT,
    msat        INTEGER,
    hash        TEXT,
    order_id    TEXT,
    phone       TEXT,
    operator    TEXT,
    ngn         INTEGER,
    entry       TEXT,
    preimage    TEXT,
    lock_tx     TEXT,
    end_tx      TEXT,
    problem     TEXT,
    drill       INTEGER NOT NULL DEFAULT 0,
    tries       INTEGER NOT NULL DEFAULT 0,
    check_at    INTEGER,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS payments_due ON payments (check_at) WHERE check_at IS NOT NULL;
  CREATE INDEX IF NOT EXISTS payments_by_payer ON payments (payer, created_at);
  CREATE INDEX IF NOT EXISTS payments_by_receiver ON payments (receiver, created_at);

  CREATE TABLE IF NOT EXISTS incoming (
    hash         TEXT PRIMARY KEY,
    state        TEXT NOT NULL,
    receiver     TEXT NOT NULL,
    link_id      TEXT,
    note         TEXT NOT NULL,
    amount       TEXT NOT NULL,
    msat         INTEGER NOT NULL,
    invoice      TEXT NOT NULL,
    invoice_id   TEXT NOT NULL,
    terms        TEXT NOT NULL,
    preimage     TEXT,
    expires_at   INTEGER NOT NULL,
    phone        TEXT,
    ngn          INTEGER,
    end_tx       TEXT,
    problem      TEXT,
    drill        INTEGER NOT NULL DEFAULT 0,
    tries        INTEGER NOT NULL DEFAULT 0,
    check_at     INTEGER,
    created_at   INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS incoming_due ON incoming (check_at) WHERE check_at IS NOT NULL;
  CREATE INDEX IF NOT EXISTS incoming_by_receiver ON incoming (receiver, created_at);
  CREATE INDEX IF NOT EXISTS incoming_by_link ON incoming (link_id);

  CREATE TABLE IF NOT EXISTS locks (
    hash         TEXT PRIMARY KEY,
    state        TEXT NOT NULL,
    receiver     TEXT NOT NULL,
    amount       TEXT NOT NULL,
    deadline     INTEGER NOT NULL,
    lock_tx      TEXT,
    end_tx       TEXT,
    problem      TEXT,
    tries        INTEGER NOT NULL DEFAULT 0,
    check_at     INTEGER,
    created_at   INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS locks_due ON locks (check_at) WHERE check_at IS NOT NULL;
  CREATE INDEX IF NOT EXISTS locks_open ON locks (state) WHERE state IN ('opening', 'open');

  CREATE TABLE IF NOT EXISTS deposits (
    id           TEXT PRIMARY KEY,
    receiver     TEXT NOT NULL,
    sender       TEXT NOT NULL,
    amount       TEXT NOT NULL,
    tx           TEXT NOT NULL,
    created_at   INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS deposits_by_receiver ON deposits (receiver, created_at);

  CREATE TABLE IF NOT EXISTS bookmarks (
    reader       TEXT PRIMARY KEY,
    cursor       TEXT NOT NULL
  ) STRICT;
`;

export interface NameRow {
  name: string;
  address: string;
  chosen_at: number;
}

export interface LinkRow {
  id: string;
  owner: string;
  title: string;
  /** Null when the payer chooses. */
  usdc: string | null;
  /** 1 when it can only be paid once. */
  once: number;
  closed: number;
  created_at: number;
}

/** What every record that moves by itself has in common. */
export interface Moving {
  state: string;
  /** The transaction that settled it. */
  end_tx: string | null;
  /** Why it did not go as planned, for the person to read. */
  problem: string | null;
  tries: number;
  /** When to look at it next. Null once it is finished. */
  check_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface PaymentRow extends Moving {
  id: string;
  kind: PaymentKind;
  state: PaymentState;
  payer: string;
  /** Who gets it, the way the payer would say it. */
  recipient: string;
  /** Their Stellar address, when they have one. */
  receiver: string | null;
  link_id: string | null;
  amount: string;
  fee: string;
  bond: string;
  deadline: number;
  invoice: string | null;
  msat: number | null;
  /** The Lightning payment hash. */
  hash: string | null;
  /** The order's number in the contract, for airtime. */
  order_id: string | null;
  phone: string | null;
  operator: string | null;
  ngn: number | null;
  /** The payer's signed authorization. */
  entry: string | null;
  /** The transaction that brought the USDC in, saved just before it is sent. */
  lock_tx: string | null;
  /** The receipt. */
  preimage: string | null;
  /** 1 when the provider misbehaves on purpose, to show what the contract does. */
  drill: number;
}

export interface IncomingRow extends Moving {
  /** The Lightning payment hash. */
  hash: string;
  state: IncomingState;
  receiver: string;
  link_id: string | null;
  note: string;
  /** What the receiver gets. The terms promise this, or a hair less. */
  amount: string;
  msat: number;
  invoice: string;
  /** What the contract knows this invoice by. */
  invoice_id: string;
  /** What the provider signed. See `promiseTerms` in the SDK. */
  terms: string;
  /** Secret until the receiver has been paid. Null once it was thrown away. */
  preimage: string | null;
  expires_at: number;
  /** Set when it buys airtime. `amount` is then 0, because nobody gets USDC. */
  phone: string | null;
  ngn: number | null;
  /** 1 when the provider keeps the money on purpose, to show what the contract does. */
  drill: number;
}

/** USDC that the contract holds for the receiver of an invoice. */
export interface LockRow extends Moving {
  /** The invoice's payment hash. */
  hash: string;
  state: "opening" | "open" | "claimed" | "returned" | "failed";
  receiver: string;
  amount: string;
  deadline: number;
  /** The transaction that locked it, saved just before it is sent. */
  lock_tx: string | null;
}

/** USDC that came to someone from outside. */
export interface DepositRow {
  /** Stellar's own number for the transfer. */
  id: string;
  receiver: string;
  sender: string;
  amount: string;
  tx: string;
  created_at: number;
}

/** How far we have read in something that never ends. */
export interface BookmarkRow {
  reader: string;
  cursor: string;
}

/** One table, read and written as plain objects. */
export class Table<Row extends object> {
  constructor(
    private readonly db: DatabaseSync,
    private readonly name: string,
    private readonly key: keyof Row & string,
  ) {}

  insert(row: Row): Row {
    const columns = Object.keys(row);
    this.db
      .prepare(`INSERT INTO ${this.name} (${columns}) VALUES (${columns.map(() => "?")})`)
      .run(...(Object.values(row) as SQLInputValue[]));
    return row;
  }

  get(key: string): Row | undefined {
    return this.find(`${this.key} = ?`, key)[0];
  }

  find(where: string, ...values: SQLInputValue[]): Row[] {
    return this.db.prepare(`SELECT * FROM ${this.name} WHERE ${where}`).all(...values) as Row[];
  }

  keys(where: string, ...values: SQLInputValue[]): string[] {
    const rows = this.db.prepare(`SELECT ${this.key} AS key FROM ${this.name} WHERE ${where}`).all(...values);
    return rows.map((row) => String(row.key));
  }

  update(key: string, changes: Partial<Row>): Row {
    const columns = Object.keys(changes).map((column) => `${column} = ?`);
    this.db
      .prepare(`UPDATE ${this.name} SET ${columns} WHERE ${this.key} = ?`)
      .run(...(Object.values(changes) as SQLInputValue[]), key);
    return this.get(key)!;
  }

  remove(key: string): void {
    this.db.prepare(`DELETE FROM ${this.name} WHERE ${this.key} = ?`).run(key);
  }
}

export class Store {
  private readonly db: DatabaseSync;
  readonly names: Table<NameRow>;
  readonly links: Table<LinkRow>;
  readonly payments: Table<PaymentRow>;
  readonly incoming: Table<IncomingRow>;
  readonly locks: Table<LockRow>;
  readonly deposits: Table<DepositRow>;
  readonly bookmarks: Table<BookmarkRow>;

  /** `path` can be ":memory:" for tests. `contract` is the one whose payments are kept here. */
  constructor(path: string, contract = "") {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;");
    this.db.exec(SCHEMA);
    this.belongTo(contract);
    this.names = new Table(this.db, "names", "name");
    this.links = new Table(this.db, "links", "id");
    this.payments = new Table(this.db, "payments", "id");
    this.incoming = new Table(this.db, "incoming", "hash");
    this.locks = new Table(this.db, "locks", "hash");
    this.deposits = new Table(this.db, "deposits", "id");
    this.bookmarks = new Table(this.db, "bookmarks", "reader");
  }

  /**
   * Payments mean nothing without the contract that holds their money. With
   * another contract all activity starts over, while names and links stay.
   */
  private belongTo(contract: string): void {
    const known = this.db.prepare("SELECT contract FROM made_for").get();
    if (known?.contract === contract) return;
    const activity = ["payments", "incoming", "locks", "deposits", "bookmarks"];
    this.db.exec(`BEGIN; ${activity.map((table) => `DROP TABLE ${table};`).join(" ")} DELETE FROM made_for;`);
    this.db.exec(SCHEMA);
    this.db.prepare("INSERT INTO made_for VALUES (?)").run(contract);
    this.db.exec("COMMIT");
  }

  close(): void {
    this.db.close();
  }
}
