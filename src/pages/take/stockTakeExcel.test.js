import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import {
  collectStockTakeItemCodes,
  createStockTakeTemplateWorkbook,
  matchStockTakeImport,
  stockTakeTemplateColumns,
} from "./stockTakeExcel.js";

const catalog = [
  {
    stockCode: "A001",
    stockName: "Retail shampoo",
    uom: "PCS",
    uomDescription: "Piece",
    linkCode: "L-RET",
    quantity: 10,
    isActive: "True",
    allowDecimalQty: false,
  },
  {
    stockCode: "A001",
    stockName: "Salon shampoo",
    uom: "PCS",
    uomDescription: "Piece",
    linkCode: "L-SAL",
    quantity: 10,
    isActive: "True",
    allowDecimalQty: false,
  },
  {
    stockCode: "B002",
    stockName: "Oil",
    uom: "ML",
    linkCode: "L-OIL",
    quantity: 4,
    isActive: "True",
    allowDecimalQty: true,
  },
  {
    stockCode: "C003",
    stockName: "Closed",
    uom: "PCS",
    linkCode: "L-OFF",
    quantity: 1,
    isActive: "False",
    allowDecimalQty: false,
  },
];

const batches = [
  { itemCode: "A001", uom: "PCS", batchNo: "B1", expDate: "2027-01-31", qty: 6 },
  { itemCode: "A001", uom: "PCS", batchNo: "B2", expDate: "2027-06-30", qty: 4 },
];

function sheet(rows) {
  return rows;
}

test("template marks required columns with a red asterisk", async () => {
  assert.deepEqual(stockTakeTemplateColumns(false), [
    "link_code",
    "item_code",
    "item_description",
    "UOM",
    "Qty",
  ]);
  assert.deepEqual(stockTakeTemplateColumns(true).slice(-2), ["batch_no", "expiry_date"]);

  const workbook = createStockTakeTemplateWorkbook(true);
  const sheet = workbook.getWorksheet("Stock Take");
  const labels = [];
  sheet.getRow(1).eachCell((cell) => {
    if (typeof cell.value === "string") {
      labels.push(cell.value);
      return;
    }
    const parts = cell.value.richText;
    assert.equal(parts[1].text, "*");
    assert.equal(parts[1].font.color.argb, "FFFF0000");
    labels.push(parts.map((part) => part.text).join(""));
  });
  assert.deepEqual(labels, [
    "link_code*",
    "item_code*",
    "item_description",
    "UOM*",
    "Qty*",
    "batch_no",
    "expiry_date",
  ]);
  assert.ok(workbook.getWorksheet("How to fill"));

  const buffer = await workbook.xlsx.writeBuffer();
  const read = XLSX.read(buffer, { type: "buffer" });
  const matrix = XLSX.utils.sheet_to_json(read.Sheets["Stock Take"], {
    header: 1,
    defval: "",
  });
  matrix.push(["L-RET", "A001", "Shampoo", "PCS", 2, "", ""]);
  const result = matchStockTakeImport(matrix, { catalog, batchOn: false });
  assert.equal(result.error, null);
  assert.equal(result.items[0].countedQty, 2);
});

test("item code and UOM sum onto one line and keep the first catalog row", () => {
  const result = matchStockTakeImport(
    sheet([
      ["Item Code", "UOM", "Count Qty"],
      ["A001", "Piece", 2],
      ["A001", "PCS", 3],
    ]),
    { catalog, batchOn: false }
  );

  assert.equal(result.error, null);
  assert.equal(result.importedCount, 1);
  assert.equal(result.items[0].stockCode, "A001");
  assert.equal(result.items[0].linkCode, "L-RET");
  assert.equal(result.items[0].countedQty, 5);
  assert.equal(result.items[0].onHandQty, 10);
  assert.equal(result.items[0].variance, -5);
  assert.equal(result.items[0].batchBreakdown, null);
});

test("link code selects the salon row for the same item and UOM", () => {
  const result = matchStockTakeImport(
    sheet([
      ["link_code", "UOM", "Qty"],
      ["L-SAL", "PCS", 0],
    ]),
    { catalog, batchOn: false }
  );

  assert.equal(result.items[0].linkCode, "L-SAL");
  assert.equal(result.items[0].countedQty, 0);
  assert.equal(result.items[0].variance, -10);
});

test("disagreeing codes, a blank quantity, and an inactive item are skipped", () => {
  const result = matchStockTakeImport(
    sheet([
      ["link_code", "item_code", "UOM", "Qty"],
      ["L-OIL", "A001", "PCS", 1],
      ["", "B002", "ML", ""],
      ["L-OFF", "", "PCS", 2],
      ["", "B002", "ML", "1.5"],
      ["", "A001", "PCS", "1.5"],
    ]),
    { catalog, batchOn: false }
  );

  assert.equal(result.importedCount, 1);
  assert.equal(result.items[0].stockCode, "B002");
  assert.equal(result.items[0].countedQty, 1.5);
  assert.deepEqual(
    result.skipped.map((row) => row.message),
    [
      "Item code and link code point at different items",
      "Qty is required",
      "Item is not active",
      "Quantity must be a whole number for UOM PCS",
    ]
  );
});

test("batch rows collapse to one line and an unknown batch is skipped", () => {
  const result = matchStockTakeImport(
    sheet([
      ["item_code", "UOM", "Qty", "batch_no", "expiry_date"],
      ["A001", "PCS", 2, "B1", "2028-01-01"],
      ["A001", "PCS", 1, "B1", ""],
      ["A001", "PCS", 4, "B2", ""],
      ["A001", "PCS", 9, "MISSING", ""],
      ["A001", "PCS", 1, "", ""],
    ]),
    { catalog, batches, batchOn: true }
  );

  assert.equal(result.importedCount, 1);
  assert.equal(result.items[0].countedQty, 8);
  assert.equal(result.items[0].hasBatchBreakdown, true);
  assert.deepEqual(
    result.items[0].batchBreakdown.map((batch) => [batch.batchNo, batch.countedQty, batch.expDate, batch.availableQty]),
    [
      ["B1", 3, "2027-01-31", 6],
      ["B2", 4, "2027-06-30", 4],
      ["", 1, null, 0],
    ]
  );
  assert.equal(result.skipped.length, 1);
  assert.match(result.skipped[0].message, /MISSING/);
});

test("No Batch keeps the expiry already stored on the empty batch row", () => {
  const result = matchStockTakeImport(
    sheet([
      ["item_code", "UOM", "Qty", "batch_no"],
      ["A001", "PCS", 3, ""],
    ]),
    {
      catalog,
      batches: [
        { itemCode: "A001", uom: "PCS", batchNo: "B1", expDate: "2027-01-31", qty: 6 },
        { itemCode: "A001", uom: "PCS", batchNo: "", expDate: "2027-05-02", qty: 4 },
      ],
      batchOn: true,
    }
  );

  assert.deepEqual(result.items[0].batchBreakdown, [
    { batchNo: "", availableQty: 4, countedQty: 3, expDate: "2027-05-02" },
  ]);
});

test("an item with no batches counts as No Batch", () => {
  const result = matchStockTakeImport(
    sheet([
      ["item_code", "UOM", "Qty", "batch_no"],
      ["B002", "ML", 2, ""],
    ]),
    { catalog, batches: [], batchOn: true }
  );

  assert.deepEqual(result.items[0].batchBreakdown, [
    { batchNo: "", availableQty: 4, countedQty: 2, expDate: null },
  ]);
});

test("batch columns are ignored when batch is off", () => {
  const result = matchStockTakeImport(
    sheet([
      ["item_code", "UOM", "Qty", "batch_no"],
      ["A001", "PCS", 2, "MISSING"],
    ]),
    { catalog, batches, batchOn: false }
  );

  assert.equal(result.skipped.length, 0);
  assert.equal(result.items[0].countedQty, 2);
  assert.equal(result.items[0].hasBatchBreakdown, false);
});

test("a file without the required columns is rejected", () => {
  const result = matchStockTakeImport([["Description", "Notes"], ["Shampoo", "x"]], {
    catalog,
  });
  assert.match(result.error, /UOM/);
  assert.equal(result.importedCount, 0);
});

test("item codes are collected before the batch lookup", () => {
  const codes = collectStockTakeItemCodes(
    [
      ["link_code", "UOM", "Qty"],
      ["L-OIL", "ML", 1],
      ["", "", ""],
    ],
    catalog
  );
  assert.deepEqual(codes.itemCodes, ["B002"]);
});
