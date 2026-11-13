import apiService from "@/services/apiService";
import { batchExchangeMessage, writeInventoryLog } from "@/services/inventoryLog";
import {
  expiryForNoBatchWrite,
  isBlankBatchNo,
  storedExpiryDay,
} from "@/utils/itemBatchMatch";

export function noBatchRowFilter(itemCode, siteCode, uom) {
  return {
    where: {
      and: [
        { itemCode },
        { siteCode },
        { uom },
        { or: [{ batchNo: "" }, { batchNo: null }] },
      ],
    },
  };
}

export async function findNoBatchRows(itemCode, siteCode, uom) {
  const rows = await apiService.get(
    `ItemBatches?filter=${encodeURIComponent(
      JSON.stringify(noBatchRowFilter(itemCode, siteCode, uom))
    )}`
  );
  return Array.isArray(rows) ? rows : [];
}

/** Date already stored on the blank batch row, or "" when that row has none. */
export async function storedNoBatchExpiry(itemCode, siteCode, uom) {
  const rows = await findNoBatchRows(itemCode, siteCode, uom);
  return storedExpiryDay(rows[0]);
}

/**
 * Add or remove quantity on the blank batch row only.
 * Named batches for the same item are not read or updated.
 * updateqty ignores expDate, so a missing date is patched onto that same row.
 */
async function recordBatchStage(audit, payload, response, error) {
  if (!audit?.trnDocNo) return;
  await writeInventoryLog({
    trnDocNo: audit.trnDocNo,
    itemCode: audit.itemCode || payload.itemcode,
    loginUser: audit.loginUser,
    siteCode: audit.siteCode || audit.sitecode || payload.sitecode,
    logMsg: batchExchangeMessage(payload, response, error),
  });
}

export async function applyNoBatchQtyChange({
  itemCode,
  siteCode,
  uom,
  qtyDelta,
  expDate,
  audit,
} = {}) {
  const delta = Number(qtyDelta);
  if (!itemCode || !siteCode || !uom || !Number.isFinite(delta) || delta === 0) {
    return null;
  }

  const payload = { itemcode: itemCode, sitecode: siteCode, uom, qty: delta };
  try {
    const updated = await applyNoBatchQtyChangeNow({
      itemCode,
      siteCode,
      uom,
      qtyDelta: delta,
      expDate,
    });
    await recordBatchStage(audit, payload, updated, null);
    return updated;
  } catch (err) {
    await recordBatchStage(audit, payload, null, err);
    throw err;
  }
}

async function applyNoBatchQtyChangeNow({
  itemCode,
  siteCode,
  uom,
  qtyDelta,
  expDate,
}) {
  const delta = qtyDelta;
  const existingRows = await findNoBatchRows(itemCode, siteCode, uom);
  const existing = existingRows[0] || null;

  if (!existing && delta > 0) {
    const createdExpiry = expiryForNoBatchWrite(null, expDate, delta);
    return apiService.post("ItemBatches", {
      itemCode,
      siteCode,
      uom,
      qty: delta,
      batchCost: 0,
      batchNo: "",
      ...(createdExpiry ? { expDate: createdExpiry } : {}),
    });
  }

  const updated = await apiService.post("ItemBatches/updateqty", {
    itemcode: itemCode,
    sitecode: siteCode,
    uom,
    qty: delta,
    batchcost: 0,
  });

  const result = updated?.result || updated || {};
  if (!isBlankBatchNo(result.batchNo) && result.batchNo != null) {
    console.error(
      "ItemBatches/updateqty did not return the no-batch row",
      result
    );
    return updated;
  }

  const dateToWrite = expiryForNoBatchWrite(
    storedExpiryDay(existing) || storedExpiryDay(result),
    expDate,
    delta
  );
  const rowId = result.id || existing?.id;
  if (dateToWrite && rowId) {
    await apiService.patch(`ItemBatches/${rowId}`, {
      itemCode,
      siteCode,
      uom,
      qty: result.qty != null ? result.qty : Number(existing?.qty || 0) + delta,
      batchCost: result.batchCost != null ? result.batchCost : existing?.batchCost ?? 0,
      batchNo: "",
      expDate: dateToWrite,
    });
  }

  return updated;
}
