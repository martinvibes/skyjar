import assert from "node:assert/strict";
import { test } from "node:test";
import { cashoutOptions, cashoutResult } from "../src/cashout";
import { decodeLnurl, encodeTerms, resolveLnurlName, sha256Hex, termsHash } from "../src/lnurl";
import { feeOn, stroopsToUsdc, usdcForMsat, usdcToStroops } from "../src/quotes";
import { resolveInput, routeOf } from "../src/resolve";
import { detectNetwork } from "../src/topups";

test("resolve: one box recognises every input kind", () => {
  assert.equal(resolveInput("$alice").kind, "cashtag");
  assert.equal(resolveInput("$alice").kind === "cashtag" && resolveInput("$alice").address, "alice@cash.app");
  assert.equal(resolveInput("08031234567").kind, "phone");
  const phone = resolveInput("08031234567");
  assert.equal(phone.kind === "phone" && phone.e164, "+2348031234567");
  assert.equal(resolveInput("alice@wallet.example").kind, "lightning_address");
  assert.equal(resolveInput("GCLDIHDPJ2HPUR2RVAPLTOUEDFZZ7JRABP46F6IZJFA55JOUQFMZPHXQ").kind, "stellar_address");
  assert.equal(resolveInput("alice*skyjar.xyz").kind, "stellar_name");
  assert.equal(resolveInput("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4").kind, "bitcoin_address");
  assert.equal(resolveInput("lnbc25m1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsypkfeqdwh5tvlqlxmq0sqjjspar2fm3n4z0").kind, "invoice");
  assert.equal(resolveInput("hello world").kind, "unknown");
  assert.equal(routeOf(resolveInput("$alice")), "lightning");
  assert.equal(routeOf(resolveInput("08031234567")), "topup");
});

test("quotes: USDC rounding always covers the msat", () => {
  const rate = 1_200_000; // msat per USDC (BTC = $83,333)
  assert.equal(usdcForMsat(1_200_000, rate), 10_000_000n); // exactly 1 USDC
  assert.equal(usdcForMsat(1_200_001, rate), 10_000_009n); // rounds up
  assert.equal(usdcForMsat(1, rate), 9n); // never zero
  assert.equal(feeOn(10_000_000n), 50_000n); // 50 bps
  assert.equal(stroopsToUsdc(15_000_000n), "1.5");
  assert.equal(usdcToStroops("1.5"), 15_000_000n);
  assert.equal(usdcToStroops("0.0000001"), 1n);
});

test("instant terms hash commits to receiver and rate", () => {
  const terms = encodeTerms("GABC", 1_200_000);
  assert.equal(terms, "skyjar:v1:GABC:1200000");
  assert.equal(termsHash(terms).length, 64);
  assert.notEqual(termsHash(terms), termsHash(encodeTerms("GABD", 1_200_000)));
  assert.equal(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("lnurl: names resolve to Stellar addresses or phones", () => {
  assert.equal(resolveLnurlName("GCLDIHDPJ2HPUR2RVAPLTOUEDFZZ7JRABP46F6IZJFA55JOUQFMZPHXQ")?.kind, "stellar");
  assert.equal(resolveLnurlName("08031234567")?.kind, "phone");
  assert.equal(resolveLnurlName("nobody"), null);
});

test("lnurl: bech32 decoding round-trips", () => {
  // lnurl1dp68g26bf4y8k... — use a known simple LNURL: https://example.com
  // generated with the reference bech32 encoder below.
  const url = "https://skyjar.example/lnurlp/GCLDIHDPJ2HPUR2RVAPLTOUEDFZZ7JRABP46F6IZJFA55JOUQFMZPHXQ/callback";
  const charset = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
  const gen = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  const polymod = (v: number[]) => {
    let chk = 1;
    for (const x of v) {
      const top = chk >>> 25;
      chk = ((chk & 0x1ffffff) << 5) ^ x;
      for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= gen[i];
    }
    return chk >>> 0;
  };
  const hrp = "lnurl";
  const bytes = [...Buffer.from(url, "utf8")];
  const words: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      words.push((acc >> bits) & 31);
    }
  }
  if (bits > 0) words.push((acc << (5 - bits)) & 31);
  const exp = [...hrp].map((c) => c.charCodeAt(0) >> 5).concat([0], [...hrp].map((c) => c.charCodeAt(0) & 31));
  const pm = polymod(exp.concat(words, [0, 0, 0, 0, 0, 0])) ^ 1;
  const checksum = Array.from({ length: 6 }, (_, i) => (pm >>> (5 * (5 - i))) & 31);
  const encoded = `${hrp}1${words.concat(checksum).map((w) => charset[w]).join("")}`;
  assert.equal(decodeLnurl(encoded), url);
});

test("topups: Nigerian network detection", () => {
  assert.equal(detectNetwork("+2348031234567"), "MTN");
  assert.equal(detectNetwork("+2348051234567"), "Glo");
  assert.equal(detectNetwork("+2348021234567"), "Airtel");
  assert.equal(detectNetwork("+2348091234567"), "9mobile");
  assert.equal(detectNetwork("+14155550100"), null);
});

test("cashout: Paycrest is listed as planned and never pretends to move money", () => {
  const opts = cashoutOptions();
  assert.equal(opts.status, "planned");
  assert.equal(opts.partner, "Paycrest");
  assert.ok(opts.corridors.some((c) => c.currency === "NGN"));
  const res = cashoutResult({
    amountUsdc: "10",
    currency: "NGN",
    beneficiary: { name: "A", account: "0123456789", institution: "GTB" },
  });
  assert.equal(res.httpStatus, 501);
  assert.equal(res.body.status, "planned");
});
