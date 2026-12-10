function isBlankBatchNo(batchNo) {
  return batchNo == null || String(batchNo).trim() === "";
}

function isFractionalQty(qty) {
  const n = Number(qty);
  return Number.isFinite(n) && !Number.isInteger(n);
}

function batchTarget(batch, quantity) {
  return {
    batchNo: isBlankBatchNo(batch.batchNo) ? "" : batch.batchNo,
    quantity,
    expDate: batch.expDate ?? null,
    batchCost: batch.batchCost,
  };
}

/**
 * Where a plus adjustment is added.
 * A single fractional row receives it, including a blank batch at -1.5.
 * Otherwise the earliest batch above 0 receives it, then a blank batch.
 */
export function selectPositiveAdjustmentBatches(allBatches, adjustmentQty) {
  const quantity = Math.abs(Number(adjustmentQty) || 0);
  const rows = Array.isArray(allBatches) ? allBatches : [];
  const fractional = rows.filter((batch) => isFractionalQty(batch.qty));

  if (fractional.length === 1) {
    return [batchTarget(fractional[0], quantity)];
  }

  const numbered = rows
    .filter((batch) => !isBlankBatchNo(batch.batchNo) && Number(batch.qty) > 0)
    .sort(
      (a, b) =>
        new Date(a.expDate || "9999-12-31") -
        new Date(b.expDate || "9999-12-31")
    );
  if (numbered.length > 0) {
    return [batchTarget(numbered[0], quantity)];
  }

  const blank = rows.find((batch) => isBlankBatchNo(batch.batchNo));
  if (blank) {
    return [batchTarget(blank, quantity)];
  }

  return [{ batchNo: "", quantity, expDate: null, batchCost: 0 }];
}

/**
 * Keep 3. and -1. while typing. Clamp a finished number to the quantity still
 * available for this batch.
 */
export function clampAdjustmentBatchEntry(raw, { transferQty, remaining }) {
  const text = raw === null || raw === undefined ? "" : String(raw);
  if (
    text === "" ||
    text === "-" ||
    text === "." ||
    text === "-." ||
    text.endsWith(".")
  ) {
    return text === "." ? "0." : text;
  }

  const n = Number(text);
  if (!Number.isFinite(n)) return "";

  if (Number(transferQty) < 0) {
    const minQty = Math.min(Number(remaining) || 0, 0);
    return Math.max(minQty, n);
  }

  const maxQty = Math.max(0, Number(remaining) || 0);
  return Math.max(0, Math.min(n, maxQty));
}
