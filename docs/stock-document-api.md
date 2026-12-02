# Stock document API

`POST /api/StockDocuments`

One remote method. One database transaction on every write. Commit only when the operation finishes. Any error rolls back the number, header, lines, and stock.

Write the tables through the models. Do not call these over HTTP: `StkMovdocHdrs`, `StkMovdocDtls`, `ControlNos/updatecontrol`, `ItemBatches/updateqty`, `Stktrns`, `Stktrnbatches`.

After commit, the screen sends mail and `SaveOutItemBatchSno`.

Not this method: print, reports, Stock Balance, Purchase Requisition, Purchase Order, Item Master, Settings, editing a posted document, deleting an Open document.

## Operations

| `operation` | Accept | Write | Status |
|---|---|---|---|
| `SAVE` | new or Open `0` | number, header, lines | `0`. No stock |
| `POST` | new or Open `0` | number, header, lines, stock | posted status in the menu table |
| `VOID` | Posted | opposite stock rows | `4` |

- `SAVE` of Posted or Void: reject.
- `POST` of Posted: return the existing movements. Do not add quantity.
- `VOID` of Void: return success. Write nothing.
- `VOID` of Open: reject.
- `VOID` body: `docNo` and `operation` only.

## Menus

| Menu | `controlDescription` | `movCode` | Header `movType` | `trnType` | Ledger `movType` | Posted | Stock |
|---|---|---|---|---|---|---|---|
| Goods Receive Note | Goods Receive Note | `GRN` | `GRN` | `GRN` | `GRN` | `7` | plus |
| Goods Transfer Out | Transfer To Other Store | `TFRT` | `TFR` | `TFRT` | `TFR` | `7` | source minus. Destination plus only when `autoPost` |
| Goods Transfer In | Transfer From Other Store | `TFRF` | `TFR` | `TFRF` | `TFR` | `7` | both stores only when `autoPost`. If off: status `7`, no `Stktrn` |
| Goods Return Note | Goods Return Note | `VGRN` | `VGRN` | `VGRN` | `VGRN` | `7` | minus |
| Stock Adjustment | Adjustment Stock | `ADJ` | `ADJ` | `ADJ` | `ADJ` | `7` | sign of `qty` |
| Stock Usage Memo | Stock Usage Memo | `SUM` | `SUM` | `SUM` | `SUM` | `7` | minus |
| Stock Take | Stock Take | `TKE` | `TKE` | `TKE` | `TKE` | `1` | counted − system. `0` allowed. No Adjustment document |

- PR-linked Goods Transfer In: destination only when HQ is already dispatched (`skipHqOnPost`). Both stores when it is not. Still requires `autoPost`.
- Transfer From / To store may differ from the login site.

## Payload

`docNo` is null on create. Send the returned `docNo` on the next Save or Post.

```json
{
  "operation": "POST",
  "docNo": null,
  "movCode": "TFRT",
  "autoPost": true,
  "docDate": "2026-11-27",
  "docRef1": "HQ TO TS",
  "docRef2": "HQ TO TS",
  "storeNo": "ZEHQ",
  "fstoreNo": "ZEHQ",
  "tstoreNo": "TS01",
  "lines": [
    {
      "lineNo": 1,
      "itemCode": "11700078",
      "uom": "PCS",
      "qty": 195,
      "price": 0,
      "amount": 0,
      "batches": [{ "batchNo": "", "qty": 195, "batchCost": 0, "expDate": null }]
    }
  ]
}
```

Also accepted on the header: `docRemk1`, `docTerm`, `docAttn`, `staffNo`, `supplyNo`, `recExpect`, bill-to and ship-to address.

Ignore if sent: `docLines`, `docQty`, `docAmt`, `docStatus`, `postDate`, `createUser`, `createDate`, and `docNo` on create.

Reject on a line: `id`, `transferType`, `batchDetails`, `allowDecimalQty`.

## Number, header, lines

When `docNo` is null, inside the transaction:

1. Read `ControlNos` by `controlDescription` + site. Several rows: lowest `controlId`.
2. Advance `controlNo` only while it still equals the value just read.
3. `docNo` = `controlPrefix` + `siteCode` + the claimed value.

- Insert `StkMovdocHdrs` at `docStatus` `0`.
- Make `StkMovdocDtls` match the request. Server sets `docId`.
- Existing Open document: update header and lines. Leave `docStatus`, `postDate`, `createUser`, `createDate` unchanged.
- Line `docAmt` = round(`qty` × `price`). Header `docQty` and `docAmt` are the sums.
- Picked batches: `ordMemo1` = `specific`, `ordMemo2` = `batchNo:qty`, `ordMemo3` = no-batch qty, `ordMemo4` = `expiry:qty`. `docBatchNo` empty when a line has more than one batch.

Line columns: `itemcode`, `itemdesc`, `docUom`, `docQty`, `docPrice`, `docAmt`, `docLineno`, `itemRemark`, `docBatchNo`, `docExpdate`, `ordMemo1`–`ordMemo4`, `recQty1`–`recQty5`, `itmBrand`, `itmRange`.

## Stock (Post only)

`Stktrn` is the record of what this document did. `ItemBatches` is the stock on hand now. When the post moves stock, write both after the header and lines, in the same transaction. Set the posted status last, then commit.

**Stktrn — the movement record.** One new row per item, per store, per unit. It says what this document changed. Leave that row's quantity as posted.

- Plus adds. Minus removes.
- Store the item code with `0000` on the end.
- `storeNo` is the store whose stock changes. Fill from-store and to-store on a transfer only.
- Store the amount twice, in amount and cost, with the same sign as the quantity.
- Stock Take: amount is the absolute variance times price. A zero variance still gets a row.
- Stock left after this row = the previous stock left for that item, store, and unit, plus this quantity. Use the figure written earlier in this same call.
- A movement dated before rows that are already saved: redo only the "stock left" figure on those later rows.
- Several lines with the same item, store, and unit become one row. Add their batch quantities.
- Adjustment only: a plus also fills the debit quantity, a minus fills the credit quantity, both as a positive number. Every other menu leaves those two empty.
- A transfer writes two rows, with opposite quantities. Transfer Out always writes the source row, and the destination row only when auto-post is on. Transfer In writes both rows only when auto-post is on.
- This document already has movement rows: return them. Do not add the quantity again.

**ItemBatches — the stock on hand now.** One row per item, per store, per unit, per batch. Post adds or subtracts the quantity. This is the current stock, not a history of the document.

- Store the item code with no `0000`.
- No batch number means `""`. Never null. Still update that blank row.
- Batch is on: add or subtract each batch on its own. A batch that already exists: change the quantity only. A new batch: also store its cost and expiry. Removing stock from a batch that does not exist: roll back.
- The batch quantities on a line must add up to the line quantity.

**Stktrnbatches — how one movement was split by batch.** Write it only when batch is on. One row per batch, tied to that movement row. A blank batch is stored as `No Batch`, and the movement's batch label is those names separated by commas. When batch is off, write no split rows and leave the movement's batch label empty.

Not enough stock where the quantity is being removed: roll back the whole call. Do not write `Itemonqties`. The other movement columns stay as in `docs/applyqty.md`.

## Void

- Read `Stktrn` for `docNo` where `trnRef` is not `VOID`. No movement rows: set status `4` only.
- Insert the opposite `Stktrn` (`trnQty`, `trnAmt`, `trnCost` negated, `trnRef` = `VOID`), the opposite `Stktrnbatches`, and the opposite `ItemBatches` qty. Keep the original rows.
- On-hand would go below zero: roll back.
- Set `docStatus` `4` last.
- One document per call.

## Response

```json
{ "docNo": "WGTOZEHQ110442", "docStatus": "7", "lines": [{ "lineNo": 1, "docId": 901, "itemCode": "11700078", "storeNo": "ZEHQ", "uom": "PCS", "stktrnId": 732, "trnQty": -195, "trnBalqty": 10 }] }
```

`SAVE`: `docNo`, `docStatus` `0`, line `docId`. No `stktrnId`.

| HTTP | When |
|---|---|
| 400 | Missing document, no lines, bad qty, batch qty does not sum to the line |
| 409 | Save of Posted or Void, Void of Open, number taken |
| 422 | Not enough stock |
| 500 | Rollback. No header left |

## Checks

1. Save: status `0`, lines present, no `Stktrn`.
2. Save fails on a line: no header, number not consumed.
3. Post: one document, posted status, stock sign matches the menu table.
4. Post fails on stock: no header, no lines, no `Stktrn`.
5. Post the same `docNo` again: no second quantity.
6. Transfer Out, `autoPost` false: source down, destination unchanged.
7. Transfer In, `autoPost` false: status `7`, no `Stktrn`.
8. Stock Take: status `1`, no Adjustment.
9. Void: opposite rows, `trnRef` `VOID`, status `4`.
10. Void fails midway: no opposite rows, status still Posted.
11. Void again: no further quantity change.
