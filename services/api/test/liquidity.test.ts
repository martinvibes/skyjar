import assert from "node:assert/strict";
import { test } from "node:test";
import type { LightningNode, NodeStatus } from "../src/lightning/node";
import { Liquidity } from "../src/sandbox/liquidity";
import type { Miner } from "../src/sandbox/miner";

const BITCOIN = 100_000_000;

/** Two nodes on a chain where nothing happens unless the miner makes it. */
function setup({ ownChain = true } = {}) {
  const channel = { peer: "provider", usable: false, can_send_msat: 0, can_receive_msat: 0 };
  const seen = { coins: 0, channels: 0, blocks: 0, moved: 0 };
  const status = (node_id: string) => ({ node_id, onchain_sats: seen.coins, channels: seen.channels ? [channel] : [] }) as unknown as NodeStatus;
  const provider = {
    status: async () => status("provider"),
    invoice: async () => ({ invoice: "lnbcrt1" }),
  } as unknown as LightningNode;
  const wallet = {
    status: async () => status("wallet"),
    newAddress: async () => "bcrt1",
    openChannel: async (_to: object, sats: number, half: number) => {
      seen.channels++;
      Object.assign(channel, { can_send_msat: sats * 1_000 - half, can_receive_msat: half });
    },
    pay: async () => void seen.moved++,
  } as unknown as LightningNode;
  const miner = {
    send: async (_address: string, bitcoin: number) => void (seen.coins += bitcoin * BITCOIN),
    mine: async (blocks: number) => {
      seen.blocks += blocks;
      channel.usable = seen.blocks >= 6;
    },
  } as unknown as Miner;
  return { liquidity: new Liquidity(provider, wallet, "provider:9735", ownChain ? miner : null), seen, channel };
}

test("opens the first channel without waiting for a block", async () => {
  const { liquidity, seen, channel } = setup();
  for (let looks = 0; looks < 3; looks++) await liquidity.tend();
  assert.equal(seen.channels, 1);
  assert.ok(channel.usable);
  await liquidity.tend();
  assert.equal(seen.blocks, 6, "no more blocks than it needs");
});

test("waits for a person on a chain that is not ours", async () => {
  const { liquidity, seen } = setup({ ownChain: false });
  await liquidity.tend();
  await liquidity.tend();
  assert.deepEqual(seen, { coins: 0, channels: 0, blocks: 0, moved: 0 });
});
