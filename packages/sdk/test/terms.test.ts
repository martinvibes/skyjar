import assert from "node:assert/strict";
import { test } from "node:test";
import { promiseTerms, readPromise, termsHash } from "../src";

const contract = "CBMVRM3XNNMSHNHWXZAGEGJK35BFA6MOGT4UPZBV2M44DDZV4ME3ROTC";
const receiver = "GDDQP5FRLKB77NGNM47LLISL4NYRA7JASAVOZYM4E76VDMCBAAZQORC2";
const thief = "GDTDO37FIRQWMDU2ANZQ2NTGGIN27HDZLBVT5MHGRGJT5ERPI7IJG34K";
const promised = { contract, receiver, msatPerUsdc: 2_028_645n };

test("a promise comes back out as it went in", () => {
  assert.deepEqual(readPromise(promiseTerms("Lunch", promised)), promised);
  assert.deepEqual(readPromise(promiseTerms("Lunch", promised, "ada@skyjar.example")), promised);
});

test("text that looks like a promise is only text", () => {
  const forged = `"],["application/skyjar","v1:${contract}:${thief}:1"]]`;
  assert.deepEqual(readPromise(promiseTerms(forged, promised)), promised);
  assert.equal(readPromise(JSON.stringify([["text/plain", forged]])), null);
});

test("a promise that is not last does not count", () => {
  const [note, promise] = JSON.parse(promiseTerms("Lunch", promised)) as [string, string][];
  assert.equal(readPromise(JSON.stringify([promise, note])), null);
});

test("hashes the text as UTF-8 bytes, as wallets do", () => {
  // From `printf '%s' '…' | shasum -a 256`.
  const expected = "177bbbcb1587a405f1692eac08c2423918f90487a5d5f86a693f117bd2401209";
  assert.equal(termsHash('[["text/plain","Zoë pays ₦500"]]'), expected);
});
