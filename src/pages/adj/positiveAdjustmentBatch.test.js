import assert from "node:assert/strict";
import test from "node:test";
import {
  clampAdjustmentBatchEntry,
  selectPositiveAdjustmentBatches,
} from "./positiveAdjustmentBatch.js";

test("plus 3.5 lands on the only blank batch at -1.5", () => {
  const [target] = selectPositiveAdjustmentBatches(
    [{ batchNo: "", qty: -1.5, expDate: null, batchCost: 0 }],
    3.5
  );
  assert.equal(target.batchNo, "");
  assert.equal(target.quantity, 3.5);
  assert.equal(-1.5 + target.quantity, 2);
});

test("plus 0.5 lands on the only batch at 1.5", () => {
  const [target] = selectPositiveAdjustmentBatches(
    [{ batchNo: "A01", qty: 1.5, expDate: "2027-01-01", batchCost: 1 }],
    0.5
  );
  assert.equal(target.batchNo, "A01");
  assert.equal(target.quantity, 0.5);
  assert.equal(1.5 + target.quantity, 2);
});

test("a fractional blank batch is used ahead of a whole numbered batch", () => {
  const [target] = selectPositiveAdjustmentBatches(
    [
      { batchNo: "A01", qty: 4, expDate: "2026-01-01", batchCost: 1 },
      { batchNo: "", qty: -1.5, expDate: null, batchCost: 0 },
    ],
    0.5
  );
  assert.equal(target.batchNo, "");
  assert.equal(target.quantity, 0.5);
});

test("a whole numbered batch still receives a plus when every batch is whole", () => {
  const [target] = selectPositiveAdjustmentBatches(
    [
      { batchNo: "A02", qty: 4, expDate: "2027-06-01", batchCost: 1 },
      { batchNo: "A01", qty: 2, expDate: "2026-01-01", batchCost: 1 },
    ],
    1
  );
  assert.equal(target.batchNo, "A01");
  assert.equal(target.quantity, 1);
});

test("typing a decimal keeps the trailing dot", () => {
  assert.equal(
    clampAdjustmentBatchEntry("3.", { transferQty: 3.5, remaining: 3.5 }),
    "3."
  );
  assert.equal(
    clampAdjustmentBatchEntry("3.5", { transferQty: 3.5, remaining: 3.5 }),
    3.5
  );
  assert.equal(
    clampAdjustmentBatchEntry("9", { transferQty: 3.5, remaining: 3.5 }),
    3.5
  );
});
