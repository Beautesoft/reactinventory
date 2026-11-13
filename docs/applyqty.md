# applyqty

**POST** `applyqty` after the header and lines are saved. Writes `Stktrn`, `ItemBatches`, and `Stktrnbatches` (batch on) in one transaction. Any failure rolls the call back.

Plus `qty` adds stock. Minus removes it. Batch quantities on a line must sum to the line `qty`.

```json
{
  "docNo": "WADJAMOY110007",
  "trnType": "ADJ",
  "movType": "ADJ",
  "trnDate": "2026-11-05",
  "docStatus": "7",
  "lines": [
    {
      "lineNo": 6,
      "itemCode": "11700078",
      "storeNo": "AMOY",
      "fstoreNo": null,
      "tstoreNo": null,
      "uom": "L",
      "qty": 3,
      "amount": 0.03,
      "itemBatchCost": 0.01,
      "batches": [
        { "batchNo": "", "qty": 3, "batchCost": 0, "expDate": null }
      ]
    }
  ]
}
```

| JSON | Saved as |
|---|---|
| `itemCode` | `ItemBatches.ITEM_CODE`. `Stktrn.ITEMCODE` is `itemCode + "0000"` |
| `storeNo` | `Stktrn.STORE_NO`, `ItemBatches.SITE_CODE` |
| `fstoreNo`, `tstoreNo` | `Stktrn.FSTORE_NO`, `TSTORE_NO`. Transfers only; otherwise null |
| `uom` | `Stktrn.Item_UOM`, `ItemBatches.UOM` |
| `batchNo` | `ItemBatches.BATCH_NO`. `""` means no batch. Never null |
| `qty` | `Stktrn.TRN_QTY`. Added to `ItemBatches.QTY` |
| `amount` | `Stktrn.TRN_AMT` and `TRN_COST`. Same sign as `qty` |
| `itemBatchCost` | `Stktrn.Item_Batch_Cost` |
| `batchCost`, `expDate` | `ItemBatches.BATCH_COST`, `EXP_DATE` — only when the batch row is new |
| `docStatus` | `StkMovdocHdrs.docStatus` |

## Batch

**Off.** One batch, `batchNo` `""`. No `Stktrnbatches` row. `Stktrn.Item_Batch` is null. Still update the blank `ItemBatches` row.

**On.** One `Stktrnbatches` row per batch. `Stktrn.Item_Batch` lists them, comma-separated; a blank batch is `No Batch`.

```json
"qty": 5,
"batches": [
  { "batchNo": "A01", "qty": 2, "batchCost": 0, "expDate": null },
  { "batchNo": "", "qty": 3, "batchCost": 0, "expDate": null }
]
```

That line: `TRN_QTY` `5`, `Item_Batch` `A01,No Batch`. `Stktrnbatches`: `A01`/`2`, `No Batch`/`3`. `ItemBatches.QTY` +`2` and +`3`.

Existing batch: change `QTY` only. New batch: insert `batchCost` and `expDate`. A minus `qty` with no batch row aborts the call.

## Stktrn

One row per line.

**Start.** Newest earlier `Stktrn` for the same item, store, and UOM (`TRN_DATE`, then `POST_TIME`, then `ID`). Use its `TRN_BALQTY`, or `0`. In the same call, use the balance just written.

**This row.** `TRN_BALQTY` = start + `qty`.

| Column | Value |
|---|---|
| `TRN_QTY` | line `qty` |
| `TRN_BALQTY` | start + `qty` |
| `TRN_AMT`, `TRN_COST` | `amount` |
| `TRN_BALCST` | previous balance cost + `amount` |
| `TRN_DB_QTY`, `TRN_CR_QTY` | null |
| `Stock_In` | `1` plus, `0` minus, null when `qty` is `0` |
| `TRN_TYPE` | `trnType` |
| `Mov_type` | `movType` |
| `Item_Batch` | batch numbers, or null when batch is off |
| `Item_Batch_Cost` | `itemBatchCost` |
| `HQ_UPDATE` | `0` |
| `TRN_POST` | commit date |
| `POST_TIME` | commit time, `HHmmss` |

Then add each batch `qty` to `ItemBatches.QTY`. `qty` `0` still inserts `Stktrn`; `QTY` stays.

## Backdated transaction

Rows already saved with a later date: rewrite `TRN_BALQTY` only. Keep `TRN_QTY`. Ignore `TRN_DB_QTY` and `TRN_CR_QTY`. Add to `ItemBatches` once. Each later row is the balance just written plus that row's `TRN_QTY`. Skip when nothing is later.

Then set `StkMovdocHdrs.docStatus` and commit. Do not write `ITEMONQTY` (a view of the latest `TRN_BALQTY`).

## Documents

| Document | `trnType` | `movType` | `qty` | `docStatus` |
|---|---|---|---|---|
| Goods receive | `GRN` | `GRN` | plus | `7` |
| Goods return | `VGRN` | `VGRN` | minus | `7` |
| Adjustment | `ADJ` | `ADJ` | plus or minus | `7` |
| Usage | `SUM` | `SUM` | minus | `7` |
| Stock take | `TKE` | `TKE` | counted − system. `0` allowed | `1` |
| Transfer out | `TFRT` | `TFR` | source minus. Destination plus only when auto post is on | `7` |
| Transfer in | `TFRF` | `TFR` | both lines, only when auto post is on. If off, do not call | `7` |

Two-store transfer: two lines, same item, UOM, and batches, opposite `qty`. `storeNo` is the store that changes.

```json
"lines": [
  { "lineNo": 1, "itemCode": "11700078", "uom": "L", "storeNo": "AMOY", "fstoreNo": "AMOY", "tstoreNo": "SHHQ", "qty": -2, "amount": 0, "batches": [{ "batchNo": "", "qty": -2, "batchCost": 0, "expDate": null }] },
  { "lineNo": 1, "itemCode": "11700078", "uom": "L", "storeNo": "SHHQ", "fstoreNo": "AMOY", "tstoreNo": "SHHQ", "qty": 2, "amount": 0, "batches": [{ "batchNo": "", "qty": 2, "batchCost": 0, "expDate": null }] }
]
```

`AMOY` −`2`, `SHHQ` +`2`. Clinic sales (`SA`) are not this call.

## Response

Return the saved `trnBalqty` and `batchQty`. If this `docNo` already has `Stktrn` rows, return them and do not add `qty` again. On failure, roll back and return the database error.

```json
{
  "docNo": "WADJAMOY110007",
  "docStatus": "7",
  "lines": [
    {
      "lineNo": 6,
      "itemCode": "11700078",
      "storeNo": "AMOY",
      "uom": "L",
      "stktrnId": 732,
      "trnQty": 3,
      "trnBalqty": 130,
      "batches": [{ "batchNo": "", "itemBatchId": 232, "batchQty": 130 }]
    }
  ]
}
```
