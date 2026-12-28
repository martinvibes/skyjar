import { StrKey } from "@stellar/stellar-sdk";
import { invoiceIn, toStroops, unwrapCode } from "@skyjar/sdk";
import { badRequest, conflict, notFound } from "../errors";
import { addressUrl, decodeLnurl, readOffer, requestInvoice } from "../lightning/lnurl";
import type { LightningNode } from "../lightning/node";
import type { Provider } from "../money/provider";
import type { Links } from "../people/links";
import type { Names } from "../people/names";
import type { Chain } from "../stellar/chain";
import type { Wallets } from "../stellar/wallets";
import type { PaymentRow, Store } from "../store";
import { readPhone, type Phone } from "./airtime";

/** The name in our own domain that the test wallet answers to. */
export const TEST_SHOP = "shop";

/** Someone we know how to pay. */
export type Payable =
  | {
      kind: "lightning";
      label: string;
      /** Set when their invoice already says how much. */
      msat: number | null;
      invoice(msat: number, note?: string): Promise<string>;
    }
  | {
      kind: "usdc";
      label: string;
      receiver: string;
      usdc: bigint | null;
      linkId: string | null;
      /** The Skyjar invoice this pays, by its hash. */
      invoiceHash: string | null;
    }
  | { kind: "airtime"; label: string; phone: Phone };

/** What was typed into the "to" box, before looking anything up. */
export type Typed =
  | { as: "invoice"; invoice: string }
  | { as: "address"; address: string; label: string }
  | { as: "lnurl"; code: string }
  | { as: "stellar"; address: string }
  | { as: "name"; name: string }
  | { as: "link"; id: string }
  | { as: "phone"; phone: Phone };

/** Work out what someone means. `domain` is where our own names and links live. */
export function readRecipient(typed: string, domain: string): Typed {
  const text = unwrapCode(typed);
  const invoice = invoiceIn(text);
  if (invoice) return { as: "invoice", invoice };

  const link = new RegExp(`^(?:https?://)?${escape(domain)}/pay/([\\w-]+)/?$`, "i").exec(text);
  if (link) return { as: "link", id: link[1]! };
  if (/^lnurl1[0-9a-z]+$/i.test(text)) return { as: "lnurl", code: text };
  if (/^\$[a-z][a-z0-9_]{0,19}$/i.test(text)) {
    return { as: "address", address: `${text.slice(1).toLowerCase()}@cash.app`, label: `${text} on Cash App` };
  }
  if (StrKey.isValidEd25519PublicKey(text) || StrKey.isValidContract(text)) return { as: "stellar", address: text };

  const phone = readPhone(text);
  if (phone) return { as: "phone", phone };

  const address = /^([\w.+-]+)@([a-z0-9.-]+(?::\d+)?)$/i.exec(text.toLowerCase());
  if (address) {
    const [, user, host] = address;
    if (host === domain) return { as: "name", name: user! };
    return { as: "address", address: address[0], label: address[0] };
  }
  if (/^[a-z0-9][a-z0-9-]{2,30}$/.test(text.toLowerCase())) return { as: "name", name: text.toLowerCase() };
  if (/^(bitcoin:|bc1|tb1|bcrt1|[13][a-km-zA-HJ-NP-Z1-9]{25,34}$)/.test(text)) {
    throw badRequest("That is an on-chain Bitcoin address. Ask for a Lightning invoice instead.");
  }
  throw badRequest("We do not know how to pay that. Try a Lightning invoice, a Lightning address, a Stellar address or a Skyjar name.");
}

export class Recipients {
  constructor(
    private readonly domain: string,
    private readonly store: Store,
    private readonly chain: Chain,
    private readonly wallets: Pick<Wallets, "canHoldUsdc">,
    private readonly provider: Provider,
    private readonly names: Names,
    private readonly links: Links,
    private readonly testWallet: LightningNode | null,
  ) {}

  async find(typed: string): Promise<Payable> {
    const to = readRecipient(typed, this.domain);
    switch (to.as) {
      case "invoice":
        return this.invoice(to.invoice);
      case "address":
        return this.offer(addressUrl(to.address), to.label);
      case "lnurl":
        return this.offer(decodeLnurl(to.code), "a Lightning wallet");
      case "stellar":
        return this.account(to.address);
      case "name":
        return this.name(to.name);
      case "link":
        return this.link(to.id);
      case "phone":
        return { kind: "airtime", label: `${to.phone.number} (${to.phone.operator})`, phone: to.phone };
    }
  }

  /** Check again just before the money moves: somebody else may have paid it in the meantime. */
  stillOwed({ kind, hash, link_id }: PaymentRow): void {
    if (kind !== "usdc") return;
    const onItsWay = (column: "hash" | "link_id", value: string) =>
      this.store.payments.find(`${column} = ? AND kind = 'usdc' AND state = 'submitted'`, value).length > 0;
    const isTaken =
      (hash && (onItsWay("hash", hash) || this.store.incoming.get(hash)?.state !== "waiting")) ||
      (link_id && this.links.open(link_id).once && onItsWay("link_id", link_id));
    if (isTaken) throw conflict("Somebody else has paid this in the meantime, or it has expired. Nothing was sent.");
  }

  private async invoice(invoice: string): Promise<Payable> {
    const { node } = this.provider.ready();
    checkNetwork(invoice, node.network);
    const facts = await this.chain.contract.invoice(invoice);
    if (facts.nodeId !== node.node_id) {
      return {
        kind: "lightning",
        label: "a Lightning invoice",
        msat: Number(facts.msat),
        invoice: async () => invoice,
      };
    }
    // One of ours: whoever it is for has a Skyjar wallet, so the USDC can go straight there.
    const ours = this.store.incoming.get(facts.paymentHash);
    if (ours?.state !== "waiting") throw badRequest("That invoice has been used or has expired.");
    if (ours.phone) throw badRequest("That invoice buys airtime. Send to the phone number itself instead.");
    const person = this.person(ours.receiver);
    const label = ours.note ? `${ours.note} (${person.label})` : person.label;
    return { ...person, label, usdc: BigInt(ours.amount), invoiceHash: ours.hash };
  }

  private async offer(url: string, label: string): Promise<Payable> {
    const offer = await readOffer(url);
    return {
      kind: "lightning",
      label,
      msat: offer.minMsat === offer.maxMsat ? offer.minMsat : null,
      invoice: async (msat, note) => {
        if (msat < offer.minMsat || msat > offer.maxMsat) {
          const [least, most] = [offer.minMsat, offer.maxMsat].map((value) => Math.floor(value / 1_000).toLocaleString("en"));
          throw badRequest(`They take between ${least} and ${most} sats.`);
        }
        return requestInvoice(offer, msat, note);
      },
    };
  }

  private name(name: string): Payable {
    const { testWallet } = this;
    if (testWallet && name === TEST_SHOP) {
      return {
        kind: "lightning",
        label: `${TEST_SHOP}@${this.domain}`,
        msat: null,
        invoice: async (msat, note) =>
          (await testWallet.invoice({ msat, expirySeconds: 900, description: note || "Test shop" })).invoice,
      };
    }
    const address = this.names.find(name);
    if (!address) throw notFound(`Nobody on Skyjar is called ${name}.`);
    return this.person(address);
  }

  private link(id: string): Payable {
    const link = this.links.open(id);
    const person = this.person(link.owner);
    const usdc = link.usdc === null ? null : BigInt(link.usdc);
    return { ...person, label: `${link.title} (${person.label})`, usdc, linkId: id };
  }

  /** An account from anywhere. Stellar lets nobody send it USDC before its owner has agreed to hold some. */
  private async account(address: string): Promise<Payable> {
    if (await this.wallets.canHoldUsdc(address)) return this.person(address);
    throw badRequest("That account cannot take Circle's test USDC yet. Its owner has to add USDC in their wallet, or sign in to Skyjar with it once.");
  }

  private person(address: string) {
    const label = this.names.of(address) ?? address;
    return { kind: "usdc" as const, label, receiver: address, usdc: null, linkId: null, invoiceHash: null };
  }
}

export function checkNetwork(invoice: string, ours: string): void {
  const theirs = networkOf(invoice);
  if (theirs === ours) return;
  throw badRequest(
    theirs === "bitcoin"
      ? "They ask for real bitcoin. This is the test version, so it can only pay test invoices."
      : `That invoice is for the ${theirs} network. This one is ${ours}.`,
  );
}

/** The Bitcoin network an invoice is for, from how it starts. */
function networkOf(invoice: string): string {
  if (invoice.startsWith("lnbcrt")) return "regtest";
  if (invoice.startsWith("lntbs")) return "signet";
  if (invoice.startsWith("lntb")) return "testnet";
  return "bitcoin";
}

/** Read an amount of USDC that someone typed. */
export function readUsdc(text: string): bigint {
  let amount: bigint;
  try {
    amount = toStroops(text);
  } catch {
    throw badRequest(`"${text}" is not an amount of USDC.`);
  }
  if (amount === 0n) throw badRequest("The amount has to be more than zero.");
  return amount;
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
