const trimItemCode = (itemcode) => String(itemcode || "").replace(/0000$/, "").trim();

export function shippedBatchKey(itemcode, uom) {
  return `${trimItemCode(itemcode)}|${String(uom || "").trim()}`;
}

export function normalizeShippedBatchNo(batchNo) {
  const raw = String(batchNo ?? "").trim();
  if (!raw || raw.toLowerCase() === "no batch") return "";
  return raw;
}

const consolidateShippedBatches = (batches) => {
  const map = new Map();
  for (const batch of batches || []) {
    const quantity = Math.abs(Number(batch.quantity) || 0);
    if (quantity <= 0) continue;
    const batchNo = normalizeShippedBatchNo(batch.batchNo);
    const key = batchNo || "__nobatch__";
    const prev = map.get(key);
    if (prev) {
      prev.quantity += quantity;
      if (!prev.expDate && batch.expDate) prev.expDate = batch.expDate;
    } else {
      map.set(key, {
        batchNo,
        quantity,
        expDate: batch.expDate || null,
        batchCost: Number(batch.batchCost) || 0,
      });
    }
  }
  return Array.from(map.values());
};

/**
 * Group HQ dispatch movements into the batches that actually left HQ.
 * Prefer Stktrnbatches; fall back to a single Stktrn.itemBatch when needed.
 */
export function groupHqShippedBatches(stktrns, batchesByStkTrnId = new Map()) {
  const grouped = new Map();

  for (const row of Array.isArray(stktrns) ? stktrns : []) {
    const key = shippedBatchKey(row.itemcode, row.itemUom);
    const existing = grouped.get(key) || [];
    const stkTrnId = row.id == null ? "" : String(row.id);
    const batchRows = batchesByStkTrnId.get(stkTrnId) || [];

    if (batchRows.length) {
      for (const batch of batchRows) {
        existing.push({
          batchNo: normalizeShippedBatchNo(batch.batchNo),
          quantity: Math.abs(Number(batch.batchQty) || 0),
          expDate: batch.expDate || row.docExpdate || null,
          batchCost: Number(batch.batchCost) || 0,
        });
      }
    } else {
      const label = String(row.itemBatch || "").trim();
      const qty = Math.abs(Number(row.trnQty) || 0);
      if (qty > 0 && label && !label.includes(",")) {
        existing.push({
          batchNo: normalizeShippedBatchNo(label),
          quantity: qty,
          expDate: row.docExpdate || null,
          batchCost: 0,
        });
      }
    }

    grouped.set(key, consolidateShippedBatches(existing));
  }

  return grouped;
}

export function fefoBatchesFromDocumentMemos(detail) {
  const batchStr = String(detail?.ordMemo2 || "").trim();
  if (!batchStr) return [];

  const expParts = detail?.ordMemo4
    ? String(detail.ordMemo4).split(",").filter(Boolean)
    : [];
  const batches = [];
  let namedIndex = 0;

  for (const part of batchStr.split(",").map((s) => s.trim()).filter(Boolean)) {
    if (part.toUpperCase().startsWith("NOBATCH:")) {
      const qty = Number(part.slice(part.indexOf(":") + 1)) || 0;
      if (qty > 0) {
        batches.push({
          batchNo: "",
          quantity: qty,
          expDate: null,
          batchCost: 0,
        });
      }
      continue;
    }

    const colon = part.indexOf(":");
    const batchNo = colon >= 0 ? part.slice(0, colon).trim() : part.trim();
    const qty = colon >= 0 ? Number(part.slice(colon + 1)) || 0 : 0;
    let expDate = null;
    if (expParts[namedIndex]) {
      const ep = expParts[namedIndex];
      const lastColon = ep.lastIndexOf(":");
      if (lastColon > 0) {
        const datePart = ep.slice(0, lastColon).trim();
        if (datePart && datePart !== "null" && datePart !== "undefined") {
          expDate = datePart;
        }
      }
    }
    namedIndex += 1;
    if (qty > 0) {
      batches.push({
        batchNo: normalizeShippedBatchNo(batchNo),
        quantity: qty,
        expDate,
        batchCost: 0,
      });
    }
  }

  const memoNoBatchQty = Number(detail?.ordMemo3 || 0);
  if (
    memoNoBatchQty > 0 &&
    !batches.some((b) => !normalizeShippedBatchNo(b.batchNo))
  ) {
    batches.push({
      batchNo: "",
      quantity: memoNoBatchQty,
      expDate: null,
      batchCost: 0,
    });
  }

  return consolidateShippedBatches(batches);
}

export function isSpecificReceiptLine(item) {
  const transferType = String(item?.transferType || "").toLowerCase();
  if (transferType === "specific") return true;
  const memo = String(item?.ordMemo1 || "").toLowerCase();
  return memo === "specific" || memo.startsWith("specific");
}

/**
 * Attach HQ-shipped batches to a FEFO receipt line.
 * Specific lines keep the batches already stored on the document.
 */
export function applyShippedBatchesToReceiptLine(item, shippedByKey) {
  if (isSpecificReceiptLine(item)) return item;

  const key = shippedBatchKey(item?.itemcode, item?.docUom);
  const shipped = shippedByKey?.get(key) || [];
  const fromMemos = shipped.length ? [] : fefoBatchesFromDocumentMemos(item);
  const fefoBatches = shipped.length ? shipped : fromMemos;

  if (!fefoBatches.length) {
    const itemCode = trimItemCode(item?.itemcode) || "item";
    throw new Error(
      `Cannot confirm receipt for ${itemCode}: HQ shipped batches were not found.`
    );
  }

  return {
    ...item,
    transferType: "fefo",
    fefoBatches,
  };
}
