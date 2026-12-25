import assert from "node:assert/strict";
import test from "node:test";
import {
  applyShippedBatchesToReceiptLine,
  fefoBatchesFromDocumentMemos,
  groupHqShippedBatches,
  shippedBatchKey,
} from "./gtiShippedBatches.js";

test("HQ dispatch batches are grouped from Stktrnbatches, not remaining HQ stock", () => {
  const grouped = groupHqShippedBatches(
    [
      {
        id: 73793,
        itemcode: "215003390000",
        itemUom: "PKT",
        trnQty: -1,
        itemBatch: "A1",
      },
    ],
    new Map([["73793", [{ batchNo: "A1", stkTrnId: "73793", batchQty: -1 }]]])
  );

  assert.deepEqual(grouped.get(shippedBatchKey("21500339", "PKT")), [
    { batchNo: "A1", quantity: 1, expDate: null, batchCost: 0 },
  ]);
});

test("receipt uses shipped HQ batches even when the GTI line is still FEFO", () => {
  const shipped = groupHqShippedBatches(
    [
      {
        id: 73793,
        itemcode: "215003390000",
        itemUom: "PKT",
        trnQty: -1,
        itemBatch: "A1",
      },
    ],
    new Map([["73793", [{ batchNo: "A1", batchQty: -1 }]]])
  );

  const line = applyShippedBatchesToReceiptLine(
    {
      itemcode: "21500339",
      docUom: "PKT",
      docQty: 1,
      transferType: "fefo",
      ordMemo1: "fefo",
      ordMemo2: "",
    },
    shipped
  );

  assert.equal(line.fefoBatches[0].batchNo, "A1");
  assert.equal(line.fefoBatches[0].quantity, 1);
});

test("document memos are the fallback when HQ batch rows are missing", () => {
  assert.deepEqual(
    fefoBatchesFromDocumentMemos({
      ordMemo2: "A1:1",
      ordMemo3: "0",
      ordMemo4: "2027-10-20:1",
    }),
    [{ batchNo: "A1", quantity: 1, expDate: "2027-10-20", batchCost: 0 }]
  );
});

test("specific receipt lines keep the batches already on the document", () => {
  const line = applyShippedBatchesToReceiptLine(
    {
      itemcode: "11600033",
      docUom: "PIECE",
      transferType: "specific",
      batchDetails: {
        individualBatches: [{ batchNo: "T33001", quantity: 1 }],
      },
    },
    new Map()
  );

  assert.equal(line.transferType, "specific");
  assert.equal(line.batchDetails.individualBatches[0].batchNo, "T33001");
});

test("confirm fails when HQ shipped batches cannot be found", () => {
  assert.throws(
    () =>
      applyShippedBatchesToReceiptLine(
        {
          itemcode: "21500339",
          docUom: "PKT",
          transferType: "fefo",
          ordMemo1: "fefo",
        },
        new Map()
      ),
    /HQ shipped batches were not found/
  );
});
