import assert from "node:assert/strict";
import { test } from "node:test";
import { dialled, operatorOf } from "../src/airtime";

test("knows the operator of a number from its first four digits", () => {
  const numbers = { "0803 123 4567": "MTN", "0812 123 4567": "Airtel", "0805 123 4567": "Glo", "0809 123 4567": "T2" };
  for (const [number, operator] of Object.entries(numbers)) assert.equal(operatorOf(number), operator, number);
  assert.equal(operatorOf("0802"), "Airtel", "before the rest is typed");
  assert.equal(operatorOf("+234 802"), "Airtel", "with the country code");
  assert.equal(operatorOf("+234 0802"), "Airtel", "with the country code and a zero too many");
  for (const nobody of ["", "0", "080", "+234", "01234567890", "0899 123 4567", "ada"]) assert.equal(operatorOf(nobody), null, nobody);
});

test("writes a number the way it is dialled", () => {
  for (const typed of ["08031234567", "0803 123-4567", "(0803) 123.4567", "+234 803 123 4567", "2348031234567", "+234 0803 123 4567"]) {
    assert.equal(dialled(typed), "08031234567", typed);
  }
});
