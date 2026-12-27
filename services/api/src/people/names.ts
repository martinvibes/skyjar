import { randomInt } from "node:crypto";
import { badRequest, conflict } from "../errors";
import type { Store } from "../store";

const FIRST = "amber brave calm clever cosmic gentle golden happy lucky mellow misty noble quick quiet silver sunny swift tidy warm wild".split(" ");
const SECOND = "badger comet crane dolphin falcon finch fox harbor heron ibex koala lark lynx maple otter panda raven river tiger willow".split(" ");
const MOST_NAMES = 10;
const TAKEN_BY_US = ["admin", "api", "help", "info", "pay", "root", "shop", "skyjar", "support", "test"];

/** Names people can be paid by. A new name does not break the old one. */
export class Names {
  constructor(
    private readonly store: Store,
    private readonly domain: string,
  ) {}

  /** Someone's current name. */
  of(address: string): string | null {
    return this.store.names.find("address = ? ORDER BY chosen_at DESC LIMIT 1", address)[0]?.name ?? null;
  }

  /** Who a name belongs to. */
  find(name: string): string | null {
    return this.store.names.get(name.toLowerCase())?.address ?? null;
  }

  /** Someone's name, making one up if they have none. */
  ensure(address: string): string {
    const existing = this.of(address);
    if (existing) return existing;
    // The more names are taken, the longer the numbers get.
    for (let numbers = 1_000; ; numbers *= 2) {
      const name = `${pick(FIRST)}-${pick(SECOND)}-${randomInt(10, numbers)}`;
      if (this.find(name)) continue;
      this.store.names.insert({ name, address, chosen_at: Date.now() });
      return name;
    }
  }

  choose(address: string, wanted: string): string {
    const name = wanted.trim().toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9]|-(?!-)){1,28}[a-z0-9]$/.test(name)) {
      throw badRequest("A name has 3 to 30 letters, digits or dashes, and starts and ends with a letter or digit.");
    }
    const owner = this.find(name);
    if (TAKEN_BY_US.includes(name) || (owner && owner !== address)) throw conflict(`${name} is taken. Try another one.`);
    if (owner) this.store.names.update(name, { chosen_at: Date.now() });
    else {
      if (this.store.names.find("address = ?", address).length >= MOST_NAMES) {
        throw conflict(`You have had ${MOST_NAMES} names, and they are all still yours. Go back to one of those.`);
      }
      this.store.names.insert({ name, address, chosen_at: Date.now() });
    }
    return name;
  }

  /** What any Lightning wallet can pay. Works for people who never chose a name too. */
  lightningAddress(address: string): string {
    return `${this.of(address) ?? address}@${this.domain}`;
  }
}

function pick(words: string[]): string {
  return words[randomInt(words.length)]!;
}
