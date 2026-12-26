import type { Moving, Table } from "../store";

const FIRST_WAIT_MS = 1_000;
const LONGEST_WAIT_MS = 30_000;

/**
 * What to do in each state. A step does one thing and returns what changed, or
 * nothing if it has to wait. It must be safe to run again, because the server
 * can stop at any moment. A state without a step is final.
 */
export type Steps<Row extends Moving> = {
  [State in Row["state"]]?: (row: Row) => Promise<Partial<Row> | void>;
};

/** Moves records from state to state until they are finished. */
export class Flow<Row extends Moving> {
  private readonly moving = new Set<string>();

  constructor(
    private readonly table: Table<Row>,
    private readonly steps: Steps<Row>,
  ) {}

  /** Move everything that is due. A record that is stuck holds up nobody else. */
  tick(): void {
    for (const id of this.table.keys("check_at <= ? ORDER BY check_at LIMIT 100", Date.now())) void this.move(id);
  }

  /** Take one record as far as it will go for now. Never throws: one bad record must not stop the server. */
  async move(id: string): Promise<void> {
    if (this.moving.has(id)) return;
    this.moving.add(id);
    try {
      while (await this.step(id));
    } catch (error) {
      console.error(`${id} could not be moved:`, error);
    } finally {
      this.moving.delete(id);
    }
  }

  /** Run one step. True if it got anywhere. */
  private async step(id: string): Promise<boolean> {
    const row = this.table.get(id);
    if (!row) return false;
    const step = this.steps[row.state as Row["state"]];
    const now = Date.now();
    if (!step) {
      this.save(id, { check_at: null });
      return false;
    }
    const changes = await step(row).catch((error: unknown) => {
      console.error(`${id} is still ${row.state}: ${error instanceof Error ? error.message : error}`);
    });
    if (changes?.state) {
      this.save(id, { tries: 0, check_at: now, updated_at: Date.now(), ...changes });
      return true;
    }
    this.save(id, { tries: row.tries + 1, check_at: Date.now() + waitAfter(row.tries), ...changes });
    return false;
  }

  private save(id: string, changes: Partial<Moving>): void {
    this.table.update(id, changes as Partial<Row>);
  }
}

function waitAfter(tries: number): number {
  return Math.min(Math.round(FIRST_WAIT_MS * 1.2 ** tries), LONGEST_WAIT_MS);
}
