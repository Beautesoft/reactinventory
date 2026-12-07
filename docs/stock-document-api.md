# Stock document API

`POST /api/StockDocuments`

One method. One transaction. Commit at the end. Any error rolls back the number, header, lines, and stock.

This method replaces those separate HTTP writes: `StkMovdocHdrs`, `StkMovdocDtls`, `ControlNos/updatecontrol`, `ItemBatches/updateqty`, `Stktrns`, and `Stktrnbatches`. Write the same tables through the models. Do not call those HTTP routes.

Reads use the existing GET calls. Purchase Requisition and Purchase Order are not this call.

## Operations

| `operation` | Accept | Write | Result |
|---|---|---|---|
| `SAVE` | new or Open `0` | number, header, lines | status `0`. No stock |
| `POST` | new or Open `0` | number, header, lines, stock | posted status in the menu table |
| `AMEND` | Posted | price, amount, remark | status stays Posted. Stock quantity unchanged |
| `VOID` | Posted, or Open with `Stktrn` rows | opposite stock rows | status `4` |
| `DELETE` | Open `0` with no `Stktrn` | delete the lines, then the header | document is gone. No stock change |

Posted means status `7`, or `1` for Stock Take.

- `SAVE` of Posted or Void: reject. Use `AMEND` for a Posted document.
- `POST` of Posted: return the existing movements. Do not add quantity.
- `AMEND` of Open or Void: reject.
- `VOID` of Void: return success. Write nothing.
- `VOID` of Open with no `Stktrn` rows: reject. Use `DELETE`.
- `DELETE` of Posted or Void: reject. Use `VOID` for a Posted document.
- `DELETE` of an Open document that already has `Stktrn` rows: reject. Use `VOID`.
- `VOID`, `DELETE`: body is `docNo` and `operation` only. The document number is not reused.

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

- Transfer In from a Purchase Requisition: destination only if HQ stock was already moved. Otherwise both stores. Still requires `autoPost`.
- From / To store may differ from the login site.

## Payload

`docNo` is null on create. Send the returned `docNo` on the next call.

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
      "itemBatchCost": 0,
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

Write `Stktrn` and `ItemBatches` after the header and lines, and only when this post moves stock. Set the posted status last.

### A Goods Receive Note

One line. Item `11700078`, store `ZEHQ`, unit `PCS` (`Item_UOM`), price `2.00`. The shelf (`ItemBatches`) already has `10`. This post receives `4`.

**`Stktrn` is one row for this item, at this store, in this unit.** Leave `TRN_QTY` as written. A later document inserts its own row.

- **Item code (`ITEMCODE`).** Add `0000` to the item code. `11700078` is saved as `117000780000`.
- **Store (`STORE_NO`).** The Goods Receive Note writes `ZEHQ`. Leave `FSTORE_NO` and `TSTORE_NO` empty.
- **Quantity (`TRN_QTY`).** A plus quantity adds stock, and a minus quantity removes it. This Goods Receive Note is `+4`.
- **Amount and cost (`TRN_AMT`, `TRN_COST`).** Write the same number in both columns, with the same sign as the quantity. `+4` at 2.00 is `+8` and `+8`.
- **Stock left (`TRN_BALQTY`).** This is the balance after this row. Find the newest older `Stktrn` for the same item, store, and unit, ordered by `TRN_DATE`, then `POST_TIME`, then `ID`. If none exists, start at `0`, then add this quantity. The older row shows `10`, so this row writes `14`.
- **Cost left (`TRN_BALCST`).** Use the same lookup for money. Older cost left `20` plus this amount `+8` writes `28`.
- **Direction (`Stock_In`).** Write `1` when the quantity is plus, and `0` when it is minus. This Goods Receive Note is `1`.
- **Type and batch cost.** `TRN_TYPE` and `Mov_type` come from the menu table. This Goods Receive Note is `GRN` and `GRN`. `Item_Batch_Cost` is the line's `itemBatchCost`. `HQ_UPDATE` is `0`.
- **When this call is saved.** `TRN_POST` is the date, `2026-12-03`. `POST_TIME` is the clock with no colon, so 16:18:05 is `161805`.
- **Debit and credit (`TRN_DB_QTY`, `TRN_CR_QTY`).** Leave both empty.

### ItemBatches

The shelf (`ItemBatches`) goes from `10` to `14`. Keep one row for this item, store, unit, and batch. Add `4` to `QTY`. This row is not a `Stktrn` row.

- **Item code (`ITEM_CODE`).** Store `11700078` with no `0000`. The store column is `SITE_CODE`.
- Find the row by `ITEM_CODE`, `SITE_CODE`, `UOM`, and `BATCH_NO`. A blank batch is `BATCH_NO` `""`, never null. Still update that row. `BATCH_NO` `A01` already there: change `QTY` only. No row for that `BATCH_NO`: insert it and also save `BATCH_COST` and `EXP_DATE`. A new batch number is typed on a Goods Receive Note only. A minus quantity with no row for that `BATCH_NO`: roll back the whole call. The batch quantities on a line must add up to the line quantity.

### Stktrnbatches

`Stktrnbatches` says how that one `Stktrn` row was split. Write one row per batch, pointing at the `Stktrn` row. Store a blank batch as `No Batch`, and write those names, separated by commas, into `Stktrn.Item_Batch`. When the line has no batch, write no `Stktrnbatches` rows and leave `Stktrn.Item_Batch` empty.

The headings below are the cases that differ from this Goods Receive Note.

### Several lines of the same item

Same item, same store, and same unit become one `Stktrn` row. Two lines of `11700078` at `ZEHQ` in `PCS`, quantities 4 and 1, become one row of `5`. Add their batch quantities into that row. Stock left is `10 + 5 = 15`. If this call already wrote a row for the same item, store, and unit, start from that row's stock left.

### A transfer

Moving 4 from `ZEHQ` to `TS01` writes two `Stktrn` rows, because the stores differ. `ZEHQ` is `-4`. `TS01` is `+4`. Both rows store `FSTORE_NO` `ZEHQ` and `TSTORE_NO` `TS01`. Amount and cost follow the quantity, so the `ZEHQ` row is `-8` and `-8`, and the `TS01` row is `+8` and `+8`. `Stock_In` is `0` on the minus row and `1` on the plus row.

### Stock Take

The quantity is counted minus the system quantity. The amount is that difference times the price, ignoring the minus sign. Counted 8 and system 10: `TRN_QTY` is `-2` and `TRN_AMT` is `4`. Counted 10 and system 10: `TRN_QTY` is `0`, and a `Stktrn` row is still written. Leave `Stock_In` empty. The shelf (`ItemBatches`) quantity does not change. If a counted batch has no shelf (`ItemBatches`) row and the counted quantity is not zero, create that row.

### Stock Adjustment

`TRN_DB_QTY` and `TRN_CR_QTY` are filled only on a stock adjustment, and both are written as a positive number. An adjustment of `+4` writes debit `4` and quantity `+4`. An adjustment of `-4` writes credit `4` and quantity `-4`.

### Backdated transaction

Use this when the document date is earlier than `Stktrn` rows already saved for the same item, store, and unit. Insert this document in that date order.

- Leave each later row's `TRN_QTY`, `TRN_DB_QTY`, and `TRN_CR_QTY` as they are. Those say what that later document did.
- Rewrite only `TRN_BALQTY` on each later row. The new stock left is the balance just written plus that row's own `TRN_QTY`.
- Add this document's quantity to `ItemBatches` once. Do not add it again for each later row. If no row is later, skip this.

Example. Item `11700078` at `ZEHQ` already has 1 Dec `+10` (stock left `10`) and 3 Dec `-4` (stock left `6`). The shelf (`ItemBatches`) has `6`. Post a Goods Receive Note dated 2 Dec for `+5`. The 3 Dec row stays `-4`. Its stock left changes from `6` to `11`, because `15 + (-4) = 11`. The shelf (`ItemBatches`) goes from `6` to `11` once.

### Not enough stock

If there is not enough stock to remove, roll back the whole call. Do not write `Itemonqties`. It is a view of the latest `TRN_BALQTY`.

## Void

- For each `Stktrn` whose `trnRef` is not `VOID`: insert the opposite quantity, amount, and cost, with `trnRef` `VOID`. Opposite batch rows. Opposite stock on hand. Keep the original rows.
- No movement rows: set status `4` only.
- On-hand would go below zero: roll back.
- Status `4` last. One document per call.

## Amend

Posted only. Same transaction.

- Header: reference, remark, attention, address.
- Existing lines: price, amount, remark. Amount = `qty × price`. Header amount = the sum.
- A movement row gets the new amount and cost. Quantity unchanged. No movement rows: header and lines only.
- Do not change quantity, stores, batches, or stock on hand. Do not add or remove a line.
- Status, post date, document number, and creator stay.
- A quantity or store change: reject. Void, then post a new document.

## Response

```json
{ "docNo": "WGTOZEHQ110442", "docStatus": "7", "lines": [{ "lineNo": 1, "docId": 901, "itemCode": "11700078", "storeNo": "ZEHQ", "uom": "PCS", "stktrnId": 732, "trnQty": -195, "trnBalqty": 10 }] }
```

`SAVE`: `docNo`, `docStatus` `0`, line `docId`. No `stktrnId`.

| HTTP | When |
|---|---|
| 400 | The body is not valid. |
| 409 | This operation does not apply to the document, or the number was taken. |
| 422 | Not enough stock. |
| 500 | Rolled back. No new document is left. An existing document stays as it was. |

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
10. Void fails midway: no opposite rows. Status stays as it was.
11. Void again: no further quantity change.
12. Delete an Open document with no `Stktrn`: header and lines are gone. Stock is unchanged.
13. Delete fails: the document is still there.
14. Delete a Posted document: rejected.
15. Amend: price, amount, and remark change. Status stays Posted. Quantity and stock on hand do not.
16. Amend that changes quantity or store: rejected.
17. Void an Open document that has `Stktrn` rows: opposite rows, status `4`.
