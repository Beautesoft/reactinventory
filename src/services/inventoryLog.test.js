import assert from "node:assert/strict";
import test from "node:test";
import {
  batchExchangeMessage,
  buildInventoryLog,
  matchStktrnResponse,
  saveInventoryLog,
  stktrnExchangeMessage,
} from "./inventoryLog.js";

test("buildInventoryLog keeps the Inventorylogs columns and a date-only createdDate", () => {
  const row = buildInventoryLog({
    trnDocNo: " WADJFESQ110003 ",
    itemCode: "117000930000",
    loginUser: "GABRIEL",
    siteCode: "FESQ",
    logMsg: " ItemBatches/updateqty 11700093 L qty 3: timeout ",
    createdDate: "2026-10-30T17:50:21.000Z",
  });
  assert.deepEqual(row, {
    trnDocNo: "WADJFESQ110003",
    itemCode: "117000930000",
    loginUser: "GABRIEL",
    siteCode: "FESQ",
    logMsg: "ItemBatches/updateqty 11700093 L qty 3: timeout",
    createdDate: "2026-10-30",
  });
});

test("a document-level line stores a null item code", () => {
  const row = buildInventoryLog({
    trnDocNo: "WADJFESQ110003",
    logMsg: "Post started",
  });
  assert.equal(row.itemCode, null);
  assert.equal(row.loginUser, "SYSTEM");
  assert.equal(row.createdDate, new Date().toISOString().slice(0, 10));
});

test("saveInventoryLog posts the row", async () => {
  const posted = [];
  const row = await saveInventoryLog(
    {
      trnDocNo: "WADJFESQ110003",
      itemCode: "117000930000",
      loginUser: "GABRIEL",
      siteCode: "FESQ",
      logMsg: "Stktrn inserted",
      createdDate: "2026-10-30",
    },
    async (path, body) => {
      posted.push({ path, body });
    }
  );
  assert.equal(posted.length, 1);
  assert.equal(posted[0].path, "Inventorylogs");
  assert.equal(posted[0].body.trnDocNo, "WADJFESQ110003");
  assert.equal(row.logMsg, "Stktrn inserted");
});

test("a failed log save does not throw", async () => {
  const row = await saveInventoryLog(
    { trnDocNo: "WADJFESQ110003", logMsg: "ItemBatches/updateqty failed" },
    async () => {
      throw new Error("down");
    }
  );
  assert.equal(row, null);
});

test("ItemBatches log shows the sent quantity beside the quantity that came back", () => {
  const sent = { itemcode: "11700093", sitecode: "FESQ", uom: "L", qty: 3 };
  assert.equal(
    batchExchangeMessage(sent, { result: { id: 279, qty: 6, batchNo: "" } }),
    'ItemBatches sent 11700093 FESQ L qty 3 -> id 279 qty 6 batch ""'
  );
  assert.equal(
    batchExchangeMessage(sent, { id: 279, qty: 3, batchNo: "" }),
    'ItemBatches sent 11700093 FESQ L qty 3 -> id 279 qty 3 batch ""'
  );
  assert.equal(
    batchExchangeMessage(sent, null),
    'ItemBatches sent 11700093 FESQ L qty 3 -> id  qty  batch ""'
  );
  assert.equal(
    batchExchangeMessage(sent, { id: 277, qty: 3, batchNo: "" }),
    'ItemBatches sent 11700093 FESQ L qty 3 -> id 277 qty 3 batch ""'
  );
  assert.equal(
    batchExchangeMessage(sent, null, new Error("Request failed with status code 400")),
    "ItemBatches sent 11700093 FESQ L qty 3: Request failed with status code 400"
  );
});

test("Stktrn log shows the sent line beside the id, quantity, and balance that came back", () => {
  const sent = {
    itemcode: "117000930000",
    storeNo: "FESQ",
    itemUom: "L",
    trnQty: 3,
    trnBalqty: 6,
  };
  assert.equal(
    stktrnExchangeMessage(sent, { id: 590, trnQty: 3, trnBalqty: 6 }),
    "Stktrn sent 117000930000 FESQ L qty 3 bal 6 -> id 590 qty 3 bal 6"
  );
  assert.equal(
    stktrnExchangeMessage(sent, null),
    "Stktrn sent 117000930000 FESQ L qty 3 bal 6 -> id  qty  bal "
  );
  assert.equal(
    stktrnExchangeMessage(sent, null, new Error("Request failed with status code 400")),
    "Stktrn sent 117000930000 FESQ L qty 3 bal 6: Request failed with status code 400"
  );
});

test("Stktrn responses match by item, UOM, and store, and duplicate lines keep their own row", () => {
  const first = { itemcode: "117000930000", storeNo: "FESQ", itemUom: "L", trnQty: 3 };
  const second = { itemcode: "117000940000", storeNo: "FESQ", itemUom: "L", trnQty: 2 };
  const response = [
    { id: 591, itemcode: "117000940000", storeNo: "FESQ", itemUom: "L", trnQty: 2, trnBalqty: 6 },
    { id: 590, itemcode: "117000930000", storeNo: "FESQ", itemUom: "L", trnQty: 3, trnBalqty: 6 },
  ];
  assert.equal(matchStktrnResponse(first, response, 0).id, 590);
  assert.equal(matchStktrnResponse(second, response, 1).id, 591);

  const sameItem = { itemcode: "117000930000", storeNo: "FESQ", itemUom: "L", trnQty: 1 };
  const duplicateResponse = [
    { id: 10, itemcode: "117000930000", storeNo: "FESQ", itemUom: "L", trnQty: 1, trnBalqty: 4 },
    { id: 11, itemcode: "117000930000", storeNo: "FESQ", itemUom: "L", trnQty: 1, trnBalqty: 5 },
  ];
  const used = new Set();
  assert.equal(matchStktrnResponse(sameItem, duplicateResponse, 0, used).id, 10);
  assert.equal(matchStktrnResponse(sameItem, duplicateResponse, 1, used).id, 11);
  assert.equal(matchStktrnResponse(sameItem, null, 0), null);
});

test("a row without a document number is not posted", async () => {
  let called = false;
  const row = await saveInventoryLog(
    { logMsg: "Post started" },
    async () => {
      called = true;
    }
  );
  assert.equal(row, null);
  assert.equal(called, false);
});
