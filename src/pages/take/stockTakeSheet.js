function sheetLineKey(item) {
  const code = String(item?.stockCode || item?.itemcode || item?.itemCode || "").trim();
  const uom = String(item?.uom || item?.itemUom || item?.docUom || item?.uomDescription || "").trim();
  return `${code}|${uom}`;
}

/**
 * Next rebuilds Step 2 from the Step 1 selection.
 * Keep counts already on the sheet, including an Excel import that has not been saved.
 */
export function keepStockTakeSheetRow(item, currentRows) {
  const key = sheetLineKey(item);
  const current = (Array.isArray(currentRows) ? currentRows : []).find(
    (row) => sheetLineKey(row) === key
  );
  if (!current) return null;
  return {
    ...item,
    onHandQty: current.onHandQty,
    countedQty: current.countedQty,
    variance: current.variance,
    batchBreakdown: current.batchBreakdown,
    hasBatchBreakdown: current.hasBatchBreakdown,
    batchNo: current.batchNo || "",
    expiryDate: current.expiryDate || null,
    remarks: current.remarks || "",
    docId: current.docId || null,
  };
}
