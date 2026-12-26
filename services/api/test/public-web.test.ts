import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { isPublic, publicLookup, readAtMost } from "../src/lightning/public-web";

test("tells the public internet from everything else", () => {
  for (const address of ["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111"]) assert.equal(isPublic(address), true, address);
  for (const address of [
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.1",
    "192.168.1.1",
    "169.254.169.254", // where clouds keep their secrets
    "100.64.0.1",
    "0.0.0.0",
    "255.255.255.255",
    "::1",
    "::",
    "fd12::1", // Railway's private network
    "fe80::1",
    "::ffff:10.0.0.1",
    "fe80::1%lo0",
    "64:ff9b::a00:1", // an IPv4 address inside an IPv6 one: 10.0.0.1
    "2002:a00:1::",
  ]) {
    assert.equal(isPublic(address), false, address);
  }
});

test("a name that leads home is not connected to", async () => {
  const found = await new Promise((resolve) => publicLookup("localhost", { all: true }, (error) => resolve(error)));
  assert.match(String(found), /not on the public internet/);
});

test("stops reading when there is too much", async () => {
  assert.equal(await readAtMost(Readable.from([Buffer.from("ab"), Buffer.from("c")]), 3), "abc");
  let sent = 0;
  const endless = Readable.from(
    (function* () {
      for (;;) {
        sent++;
        yield Buffer.alloc(1_000);
      }
    })(),
  );
  await assert.rejects(readAtMost(endless, 10_000), /too long/);
  assert.ok(sent < 100, `read ${sent} kB`);
});
