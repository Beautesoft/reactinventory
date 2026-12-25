import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPrHeaderFromReplenishment,
  buildPrLinesFromReplenishment,
  buildReorderStockMap,
  buildReplenishmentPreview,
  buildReplenishmentRows,
  paginateReplenishmentRows,
  replenishmentRequestQty,
  replenishmentRowKey,
  resolveReplenishmentSupplier,
  selectableReplenishmentRows,
  supplierOptionsForReplenishment,
  validateReplenishmentGenerate,
} from "./replenishment.js";

const stock = {
  itemCode: "11600033",
  itemName: "Shampoo",
  itemDept: "D1",
  itemBrand: "B1",
  itemRange: "R1",
  itemIsactive: true,
  reorderActive: true,
  reorderMinqty: 10,
  itemSupp: "DERMAC",
};

test("list keeps items at or below reorder min and calculates shortfall", () => {
  const stockByCode = buildReorderStockMap([stock], {});
  const rows = buildReplenishmentRows({
    siteCode: "ZE01",
    siteLabel: "Outlet",
    invResponse: {
      result: [
        { stockCode: "11600033", stockName: "Shampoo", quantity: 3, uom: "BOTTLE", Price: 12 },
        { stockCode: "11600099", stockName: "Other", quantity: 1, uom: "PCS", Price: 5 },
      ],
    },
    stockByCode,
    filters: {},
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].OnHand, 3);
  assert.equal(rows[0].ReorderMin, 10);
  assert.equal(rows[0].Shortfall, 7);
  assert.equal(rows[0].SuggestedQty, 7);
  assert.equal(rows[0].RequestQty, "");
  assert.equal(rows[0].Status, "Low");
});

test("on-hand above reorder min is excluded and zero on-hand is Critical", () => {
  const stockByCode = buildReorderStockMap(
    [
      stock,
      { ...stock, itemCode: "11600034", itemName: "Mask", reorderMinqty: 4 },
    ],
    {}
  );
  const rows = buildReplenishmentRows({
    siteCode: "ZE01",
    siteLabel: "Outlet",
    invResponse: {
      result: [
        { stockCode: "11600033", quantity: 11, uom: "BOTTLE" },
        { stockCode: "11600034", quantity: 0, uom: "PCS" },
      ],
    },
    stockByCode,
    filters: {},
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].ItemCode, "11600034");
  assert.equal(rows[0].Shortfall, 4);
  assert.equal(rows[0].SuggestedQty, 4);
  assert.equal(rows[0].RequestQty, "");
  assert.equal(rows[0].Status, "Critical");
});

test("item filter and unselected lines are left out of the PR", () => {
  const stockByCode = buildReorderStockMap(
    [stock, { ...stock, itemCode: "11600034", itemName: "Hair Mask" }],
    {}
  );
  const rows = buildReplenishmentRows({
    siteCode: "ZE01",
    siteLabel: "Outlet",
    invResponse: {
      result: [
        { stockCode: "11600033", stockName: "Shampoo", quantity: 10, uom: "BOTTLE" },
        { stockCode: "11600034", stockName: "Hair Mask", quantity: 1, uom: "PCS" },
      ],
    },
    stockByCode,
    filters: { itemQuery: "mask" },
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].ItemName, "Hair Mask");

  const selected = selectableReplenishmentRows(rows, new Set());
  assert.equal(selected.length, 0);

  const selectedRows = [
    { ItemCode: "11600033", UomCode: "BOTTLE", SuggestedQty: 0, RequestQty: 2 },
    { ItemCode: "11600034", UomCode: "PCS", SuggestedQty: 3, RequestQty: 3 },
  ];
  const keys = new Set(selectedRows.map((row) => replenishmentRowKey(row)));
  assert.deepEqual(
    selectableReplenishmentRows(selectedRows, keys).map((row) => row.ItemCode),
    ["11600033", "11600034"]
  );
  assert.equal(replenishmentRequestQty(selectedRows[0]), 2);
});

test("outlet PR goes to HQ and HQ PR requires one external supplier", () => {
  assert.deepEqual(
    resolveReplenishmentSupplier({ isHq: false }),
    { suppCode: "HQ", supplierName: "HQ Warehouse" }
  );

  assert.throws(
    () => resolveReplenishmentSupplier({ isHq: true, supplierCode: "" }),
    /select a supplier/i
  );
  assert.throws(
    () =>
      resolveReplenishmentSupplier({
        isHq: true,
        supplierCode: "ZENTH BEAUTY SDN BHD (HQ)",
      }),
    /HQ Warehouse/i
  );

  const hqOptions = supplierOptionsForReplenishment(
    [
      { splyCode: "HQ", supplydesc: "HQ Warehouse" },
      { splyCode: "ZENTH BEAUTY SDN BHD (HQ)", supplydesc: "ZENTH BEAUTY SDN BHD (HQ)" },
      { splyCode: "DERMAC INTERNATIONAL SDN BHD", supplydesc: "DERMAC INTERNATIONAL SDN BHD" },
    ],
    { isHq: true }
  );
  assert.deepEqual(
    hqOptions.map((item) => item.value),
    ["DERMAC INTERNATIONAL SDN BHD"]
  );
});

test("generate validation and PR payload follow the PR screen defaults", () => {
  assert.match(
    validateReplenishmentGenerate({ isHq: false, selectedRows: [] }),
    /Select at least one line/
  );
  assert.match(
    validateReplenishmentGenerate({
      isHq: true,
      supplierCode: "",
      selectedRows: [{ ItemCode: "11600033", RequestQty: 2 }],
    }),
    /select a supplier/i
  );

  const lines = buildPrLinesFromReplenishment(
    [
      {
        ItemCode: "11600033",
        ItemName: "Shampoo",
        UomCode: "BOTTLE",
        SuggestedQty: 7,
        RequestQty: 9,
        Price: 12.5,
        Brand: "Brand A",
        BrandCode: "B1",
      },
    ],
    { siteCode: "ZE01" }
  );
  assert.equal(lines[0].reqdQty, 9);
  assert.equal(lines[0].docUom, "BOTTLE");
  assert.equal(lines[0].itemRemark1, "fefo-BOTTLE");
  assert.equal(lines[0].reqdAmt, 112.5);

  const header = buildPrHeaderFromReplenishment({
    userDetails: { siteCode: "ZE01", username: "nick" },
    supplier: { suppCode: "HQ", supplierName: "HQ Warehouse" },
    lines,
  });
  assert.equal(header.suppCode, "HQ");
  assert.equal(header.reqStatus, "Posted");
  assert.equal(header.reqTtqty, 9);
  assert.equal(header.reqRemk1, "Created from Replenishment");
});

test("preview lists selected lines, request qty, site, and supplier", () => {
  const preview = buildReplenishmentPreview({
    siteLabel: "BeautySalon (Kota Damansara) - Demo",
    siteCode: "ZE01",
    supplier: { suppCode: "HQ", supplierName: "HQ Warehouse" },
    selectedRows: [
      {
        ItemCode: "11600033",
        ItemName: "AVD MILD CLEANSER - 150ML",
        UOM: "BOTTLE",
        OnHand: 9,
        ReorderMin: 10,
        SuggestedQty: 1,
        RequestQty: 4,
        Status: "Low",
      },
      {
        ItemCode: "11600402",
        ItemName: "PRODUCT ABC",
        UOM: "BOTTLE",
        OnHand: 0,
        ReorderMin: 5,
        Shortfall: 5,
        SuggestedQty: 5,
        RequestQty: 5,
        Status: "Critical",
      },
    ],
  });

  assert.equal(preview.site, "BeautySalon (Kota Damansara) - Demo");
  assert.equal(preview.requestTo, "HQ Warehouse");
  assert.equal(preview.lineCount, 2);
  assert.equal(preview.totalQty, 9);
  assert.equal(preview.lines[0].RequestQty, 4);
  assert.equal(preview.lines[1].Status, "Critical");
});

test("pagination slices the filtered list and clamps an out-of-range page", () => {
  const rows = Array.from({ length: 24 }, (_, index) => ({
    ItemCode: String(11600000 + index),
  }));

  const first = paginateReplenishmentRows(rows, 1);
  assert.equal(first.pageSize, 10);
  assert.equal(first.total, 24);
  assert.equal(first.totalPages, 3);
  assert.equal(first.from, 1);
  assert.equal(first.to, 10);
  assert.equal(first.rows.length, 10);
  assert.equal(first.rows[0].ItemCode, "11600000");

  const second = paginateReplenishmentRows(rows, 2);
  assert.equal(second.from, 11);
  assert.equal(second.to, 20);
  assert.equal(second.rows[0].ItemCode, "11600010");

  const last = paginateReplenishmentRows(rows, 9);
  assert.equal(last.page, 3);
  assert.equal(last.from, 21);
  assert.equal(last.to, 24);
  assert.equal(last.rows.length, 4);

  const empty = paginateReplenishmentRows([], 2);
  assert.equal(empty.page, 1);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.from, 0);
  assert.equal(empty.to, 0);
  assert.equal(empty.rows.length, 0);
});

test("request qty must be entered, greater than 0, and follow UOM decimal rules", () => {
  assert.match(
    validateReplenishmentGenerate({
      isHq: false,
      selectedRows: [{ ItemCode: "11600033", Shortfall: 1, RequestQty: "" }],
    }),
    /Enter Request Qty/
  );
  assert.equal(replenishmentRequestQty({ Shortfall: 1, RequestQty: "" }), 0);
  assert.match(
    validateReplenishmentGenerate({
      isHq: false,
      selectedRows: [{ ItemCode: "11600033", SuggestedQty: 1, RequestQty: 0 }],
    }),
    /greater than 0/
  );
  assert.match(
    validateReplenishmentGenerate({
      isHq: false,
      selectedRows: [
        {
          ItemCode: "11600033",
          UOM: "BOTTLE",
          SuggestedQty: 1,
          RequestQty: 1.5,
          allowDecimalQty: false,
        },
      ],
    }),
    /whole number/
  );
  assert.equal(
    validateReplenishmentGenerate({
      isHq: false,
      selectedRows: [
        {
          ItemCode: "11600033",
          SuggestedQty: 1,
          RequestQty: 1.5,
          allowDecimalQty: true,
        },
      ],
    }),
    ""
  );
});
