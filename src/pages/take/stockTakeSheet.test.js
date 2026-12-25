import assert from "node:assert/strict";
import test from "node:test";
import { keepStockTakeSheetRow } from "./stockTakeSheet.js";

test("Next keeps an imported count and batch breakdown already on the sheet", () => {
  const kept = keepStockTakeSheetRow(
    {
      stockCode: "11600001",
      uom: "BOTTLE",
      quantity: 128,
      stockName: "AVD ABSOLUTE REPAIRER - 15G",
    },
    [
      {
        stockCode: "11600001",
        uom: "BOTTLE",
        onHandQty: 128,
        countedQty: 6,
        variance: -122,
        hasBatchBreakdown: true,
        batchBreakdown: [
          { batchNo: "A01", countedQty: 3, expDate: "2025-11-29" },
          { batchNo: "", countedQty: 3, expDate: "2027-05-02" },
        ],
        remarks: "from excel",
      },
    ]
  );

  assert.equal(kept.countedQty, 6);
  assert.equal(kept.variance, -122);
  assert.equal(kept.hasBatchBreakdown, true);
  assert.equal(kept.batchBreakdown[1].countedQty, 3);
  assert.equal(kept.remarks, "from excel");
  assert.equal(kept.stockName, "AVD ABSOLUTE REPAIRER - 15G");
});

test("Next leaves a newly selected item blank", () => {
  const kept = keepStockTakeSheetRow(
    { stockCode: "11600002", uom: "BOTTLE", quantity: 41 },
    [{ stockCode: "11600001", uom: "BOTTLE", countedQty: 5 }]
  );
  assert.equal(kept, null);
});
