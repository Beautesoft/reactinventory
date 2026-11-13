import assert from "node:assert/strict";
import test from "node:test";
import { expiryForNoBatchWrite, isBlankBatchNo } from "./itemBatchMatch.js";

test("a blank no-batch row takes the receipt date", () => {
  assert.equal(expiryForNoBatchWrite(null, "2027-11-02", 1), "2027-11-02");
  assert.equal(expiryForNoBatchWrite("1900-01-01", "2027-11-02T00:00:00.000Z", 4), "2027-11-02");
});

test("an existing no-batch date is kept", () => {
  assert.equal(expiryForNoBatchWrite("2026-01-15", "2030-01-01", 2), "");
});

test("a reduction does not write a date", () => {
  assert.equal(expiryForNoBatchWrite(null, "2027-11-02", -1), "");
});

test("blank batch numbers are the no-batch row", () => {
  assert.equal(isBlankBatchNo(""), true);
  assert.equal(isBlankBatchNo(null), true);
  assert.equal(isBlankBatchNo("A01"), false);
});
