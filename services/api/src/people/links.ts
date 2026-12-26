import { randomBytes } from "node:crypto";
import { fromStroops, type OwnPayLink, type PayLink } from "@skyjar/sdk";
import { badRequest, conflict, notFound } from "../errors";
import type { LinkRow, Store } from "../store";
import type { Names } from "./names";

const LONGEST_TITLE = 80;

/** Pages where anyone can pay someone, with or without a Skyjar wallet. */
export class Links {
  constructor(
    private readonly store: Store,
    private readonly names: Names,
    private readonly siteUrl: string,
  ) {}

  create(owner: string, wanted: { title: string; usdc: bigint | null; once: boolean }): OwnPayLink {
    const title = wanted.title.trim();
    if (!title || title.length > LONGEST_TITLE) throw badRequest(`Say what it is for, in up to ${LONGEST_TITLE} letters.`);
    const row = this.store.links.insert({
      id: randomBytes(6).toString("base64url"),
      owner,
      title,
      usdc: wanted.usdc?.toString() ?? null,
      once: wanted.once ? 1 : 0,
      closed: 0,
      created_at: Date.now(),
    });
    return this.forOwner(row);
  }

  close(owner: string, id: string): OwnPayLink {
    const link = this.store.links.get(id);
    if (link?.owner !== owner) throw notFound("You have no such link.");
    return this.forOwner(this.store.links.update(id, { closed: 1 }));
  }

  /** The link, if it can still be paid. */
  open(id: string): LinkRow {
    const link = this.get(id);
    if (!this.isOpen(link)) throw conflict(link.closed ? "This link is closed." : "This has been paid already.");
    return link;
  }

  of(owner: string): OwnPayLink[] {
    return this.store.links.find("owner = ? ORDER BY created_at DESC LIMIT 200", owner).map((row) => this.forOwner(row));
  }

  view(id: string): PayLink {
    return this.forAnyone(this.get(id));
  }

  private get(id: string): LinkRow {
    const link = this.store.links.get(id);
    if (!link) throw notFound("There is no such link.");
    return link;
  }

  private isOpen(link: LinkRow): boolean {
    return !link.closed && !(link.once && this.amounts(link.id).length > 0);
  }

  /** What came in through a link, over Lightning and from Skyjar wallets. */
  private amounts(id: string): bigint[] {
    return [
      ...this.store.incoming.find("link_id = ? AND state IN ('delivered', 'settled', 'made_good')", id),
      ...this.store.payments.find("link_id = ? AND state = 'settled'", id),
    ].map((row) => BigInt(row.amount));
  }

  private forAnyone(row: LinkRow): PayLink {
    return {
      id: row.id,
      url: `${this.siteUrl}/pay/${row.id}`,
      title: row.title,
      usdc: row.usdc && fromStroops(row.usdc),
      once: row.once === 1,
      open: this.isOpen(row),
      owner: { address: row.owner, name: this.names.of(row.owner) ?? row.owner },
      createdAt: row.created_at,
    };
  }

  private forOwner(row: LinkRow): OwnPayLink {
    const amounts = this.amounts(row.id);
    return {
      ...this.forAnyone(row),
      payments: amounts.length,
      total: fromStroops(amounts.reduce((sum, amount) => sum + amount, 0n)),
    };
  }
}
