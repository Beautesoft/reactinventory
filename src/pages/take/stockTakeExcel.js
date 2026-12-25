import ExcelJS from "exceljs";
import { pickItemBatch, storedExpiryDay } from "../../utils/itemBatchMatch.js";

/**
 * Stock take Excel import.
 * One file is one document. Each row is a counted line.
 * The sheet supplies the count only. Date, store, system quantity, and variance
 * stay on the stock take screen.
 */

const HEADER_ALIASES = {
  link_code: ["link_code", "linkcode"],
  item_code: ["item_code", "itemcode", "stock_code", "stockcode"],
  item_description: ["item_description", "item_desc", "itemdesc", "description", "stock_name", "stockname"],
  uom: ["uom", "item_uom", "itemuom", "doc_uom", "docuom"],
  qty: ["qty", "quantity", "count_qty", "counted_qty", "counted_quantity", "countqty"],
  batch_no: ["batch_no", "batchno", "batch", "batch_number", "batchnumber"],
  expiry_date: ["expiry_date", "expirydate", "expiry", "exp_date", "expdate"],
};

function text(value) {
  return String(value ?? "").trim();
}

function same(left, right) {
  return text(left).toLowerCase() === text(right).toLowerCase();
}

function headerKey(value) {
  return text(value)
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

function itemCodeOf(item) {
  return text(item?.stockCode || item?.itemcode || item?.itemCode || item?.ItemCode);
}

function linkOf(item) {
  return text(item?.linkCode || item?.LinkCode || item?.link_code);
}

function lineUom(item) {
  return text(item?.uom || item?.itemUom || item?.uomDescription);
}

function uomCandidates(item) {
  return [item?.uom, item?.itemUom, item?.uomDescription].map(text).filter(Boolean);
}

function lineKey(item) {
  return `${itemCodeOf(item)}|${lineUom(item)}`;
}

function isActiveItem(item) {
  return item?.isActive === "True";
}

function addQty(left, right) {
  return Math.round((Number(left) + Number(right)) * 10000) / 10000;
}

function displayVariance(counted, onHand) {
  const countedQty = Number(counted) || 0;
  const systemQty = Number(onHand) || 0;
  return systemQty < 0 ? countedQty : countedQty - systemQty;
}

function isValidCount(value, item) {
  if (value === "" || value == null) return false;
  const allowDecimal = item?.allowDecimalQty === true;
  const raw = String(value);
  if (allowDecimal) {
    return /^\d+(\.\d+)?$/.test(raw) && Number.isFinite(Number(raw));
  }
  const qty = Number(raw);
  return Number.isFinite(qty) && qty >= 0 && Number.isInteger(qty);
}

function qtyMessage(item) {
  if (item?.allowDecimalQty) return "Please enter a valid quantity";
  const uom = lineUom(item);
  return uom
    ? `Quantity must be a whole number for UOM ${uom}`
    : "Quantity must be a whole number";
}

function mapHeaderRow(row) {
  if (!Array.isArray(row)) return null;
  const found = {};
  row.forEach((value, index) => {
    const key = headerKey(value);
    if (!key) return;
    for (const [role, aliases] of Object.entries(HEADER_ALIASES)) {
      if (found[role] == null && aliases.includes(key)) found[role] = index;
    }
  });
  if (found.uom == null || found.qty == null) return null;
  if (found.item_code == null && found.link_code == null) return null;
  return found;
}

function cell(row, index) {
  if (index == null || index < 0) return "";
  return row?.[index] ?? "";
}

export function readStockTakeMatrix(matrix) {
  const rows = Array.isArray(matrix) ? matrix : [];
  let headerIndex = -1;
  let columns = null;
  for (let index = 0; index < Math.min(rows.length, 15); index += 1) {
    const mapped = mapHeaderRow(rows[index]);
    if (mapped) {
      headerIndex = index;
      columns = mapped;
      break;
    }
  }
  if (!columns) {
    return {
      error: "The file needs link_code or item_code, UOM, and Qty columns.",
      entries: [],
    };
  }

  const entries = [];
  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index] || [];
    const itemCode = text(cell(row, columns.item_code));
    const linkCode = text(cell(row, columns.link_code));
    const uom = text(cell(row, columns.uom));
    const qtyRaw = text(cell(row, columns.qty)).replace(/,/g, "");
    const batchNo = text(cell(row, columns.batch_no));
    const expiry = text(cell(row, columns.expiry_date));
    const description = text(cell(row, columns.item_description));
    if (!itemCode && !linkCode && !uom && !qtyRaw && !batchNo && !description) continue;
    entries.push({
      row: index + 1,
      itemCode,
      linkCode,
      uom,
      qtyRaw,
      batchNo,
      expiry,
    });
  }
  return { error: null, entries };
}

function resolveCatalog(entry, catalog) {
  const rows = Array.isArray(catalog) ? catalog : [];
  const active = rows.filter(isActiveItem);
  const uomMatches = (row) => uomCandidates(row).some((uom) => same(uom, entry.uom));
  const byItem = entry.itemCode
    ? active.find((row) => same(itemCodeOf(row), entry.itemCode) && uomMatches(row))
    : null;
  const byLink = entry.linkCode
    ? active.find((row) => same(linkOf(row), entry.linkCode) && uomMatches(row))
    : null;

  if (entry.itemCode && entry.linkCode) {
    if (!byItem || !byLink || lineKey(byItem) !== lineKey(byLink)) {
      return { error: "Item code and link code point at different items" };
    }
    return { item: byItem };
  }

  const matched = entry.itemCode ? byItem : byLink;
  if (matched) return { item: matched };

  const inactive = rows.find((row) => {
    if (isActiveItem(row) || !uomMatches(row)) return false;
    if (entry.itemCode && same(itemCodeOf(row), entry.itemCode)) return true;
    return entry.linkCode && same(linkOf(row), entry.linkCode);
  });
  if (inactive) return { error: "Item is not active" };
  return { error: "No matching item for this code and UOM" };
}

function batchesForItem(batches, item) {
  const code = itemCodeOf(item);
  const uom = lineUom(item);
  return (Array.isArray(batches) ? batches : []).filter((batch) => {
    const batchCode = text(batch?.itemCode || batch?.itemcode);
    const batchUom = text(batch?.uom || batch?.itemUom);
    return same(batchCode, code) && (!batchUom || same(batchUom, uom) || uomCandidates(item).some((candidate) => same(candidate, batchUom)));
  });
}

function availableQtyFor(itemBatches, picked) {
  const batchNo = text(picked?.batchNo);
  const expiry = storedExpiryDay(picked);
  return itemBatches
    .filter((batch) => text(batch?.batchNo) === batchNo && storedExpiryDay(batch) === expiry)
    .reduce((sum, batch) => addQty(sum, Number(batch?.qty) || 0), 0);
}

function sheetItem(item, countedQty, batchBreakdown) {
  const onHandQty = Number(item?.quantity) || 0;
  return {
    ...item,
    onHandQty,
    countedQty,
    variance: displayVariance(countedQty, onHandQty),
    batchBreakdown,
    hasBatchBreakdown: Array.isArray(batchBreakdown) && batchBreakdown.length > 0,
    batchNo: "",
    expiryDate: null,
    remarks: item?.remarks || "",
  };
}

function assignBatches(group, batches) {
  const itemBatches = batchesForItem(batches, group.item);
  const named = new Map();
  let noBatchQty = null;
  const skipped = [];

  group.parts.forEach((part) => {
    if (!part.batchNo) {
      noBatchQty = addQty(noBatchQty || 0, part.qty);
      return;
    }
    const picked = pickItemBatch(itemBatches, {
      batchNo: part.batchNo,
      expDate: part.expiry,
    });
    if (!picked) {
      skipped.push({
        row: part.row,
        message: `Batch ${part.batchNo} is not on this item`,
      });
      return;
    }
    const key = `${text(picked.batchNo)}|${storedExpiryDay(picked)}`;
    const current = named.get(key) || {
      batchNo: text(picked.batchNo),
      expDate: storedExpiryDay(picked) || null,
      countedQty: 0,
      availableQty: availableQtyFor(itemBatches, picked),
    };
    current.countedQty = addQty(current.countedQty, part.qty);
    named.set(key, current);
  });

  if (named.size === 0 && noBatchQty == null) {
    return { item: null, skipped };
  }

  const breakdown = [...named.values()];
  if (noBatchQty != null) {
    const emptyRows = itemBatches.filter((batch) => !text(batch?.batchNo));
    const storedNoBatch = emptyRows.reduce((sum, batch) => addQty(sum, Number(batch?.qty) || 0), 0);
    const storedExpiry = emptyRows.map((batch) => storedExpiryDay(batch)).find(Boolean) || null;
    breakdown.push({
      batchNo: "",
      availableQty: itemBatches.length === 0 ? Number(group.item.quantity) || 0 : storedNoBatch,
      countedQty: noBatchQty,
      expDate: storedExpiry,
    });
  }

  const countedQty = breakdown.reduce((sum, batch) => addQty(sum, batch.countedQty), 0);
  return { item: sheetItem(group.item, countedQty, breakdown), skipped };
}

export function collectStockTakeItemCodes(matrix, catalog) {
  const read = readStockTakeMatrix(matrix);
  if (read.error) return { error: read.error, itemCodes: [] };
  const codes = new Set();
  read.entries.forEach((entry) => {
    if (!entry.uom || (!entry.itemCode && !entry.linkCode)) return;
    const resolved = resolveCatalog(entry, catalog);
    if (resolved.item) codes.add(itemCodeOf(resolved.item));
  });
  return { error: null, itemCodes: [...codes] };
}

export function matchStockTakeImport(matrix, { catalog = [], batches = [], batchOn = false } = {}) {
  const read = readStockTakeMatrix(matrix);
  if (read.error) {
    return { error: read.error, items: [], skipped: [], importedCount: 0 };
  }

  const skipped = [];
  const groups = new Map();

  read.entries.forEach((entry) => {
    if (!entry.uom) {
      skipped.push({ row: entry.row, message: "UOM is required" });
      return;
    }
    if (!entry.itemCode && !entry.linkCode) {
      skipped.push({ row: entry.row, message: "Item code or link code is required" });
      return;
    }
    const resolved = resolveCatalog(entry, catalog);
    if (resolved.error) {
      skipped.push({ row: entry.row, message: resolved.error });
      return;
    }
    if (!entry.qtyRaw) {
      skipped.push({ row: entry.row, message: "Qty is required" });
      return;
    }
    if (!isValidCount(entry.qtyRaw, resolved.item)) {
      skipped.push({ row: entry.row, message: qtyMessage(resolved.item) });
      return;
    }

    const key = lineKey(resolved.item);
    if (!groups.has(key)) groups.set(key, { item: resolved.item, parts: [] });
    groups.get(key).parts.push({
      row: entry.row,
      qty: Number(entry.qtyRaw),
      batchNo: batchOn ? entry.batchNo : "",
      expiry: batchOn ? entry.expiry : "",
    });
  });

  const items = [];
  groups.forEach((group) => {
    if (!batchOn) {
      const countedQty = group.parts.reduce((sum, part) => addQty(sum, part.qty), 0);
      items.push(sheetItem(group.item, countedQty, null));
      return;
    }
    const assigned = assignBatches(group, batches);
    skipped.push(...assigned.skipped);
    if (assigned.item) items.push(assigned.item);
  });

  return {
    error: null,
    items,
    skipped,
    importedCount: items.length,
  };
}

const REQUIRED_TEMPLATE_COLUMNS = new Set(["link_code", "item_code", "UOM", "Qty"]);

export function stockTakeTemplateColumns(batchOn) {
  const columns = ["link_code", "item_code", "item_description", "UOM", "Qty"];
  if (batchOn) columns.push("batch_no", "expiry_date");
  return columns;
}

export function stockTakeTemplateHeader(name) {
  if (!REQUIRED_TEMPLATE_COLUMNS.has(name)) return name;
  return {
    richText: [
      { text: name, font: { bold: true, color: { argb: "FF000000" } } },
      { text: "*", font: { bold: true, color: { argb: "FFFF0000" } } },
    ],
  };
}

export function stockTakeTemplateInstructions(batchOn) {
  const lines = [
    "One file is one stock take. Each row is one counted line.",
    "A red asterisk marks a required column. Fill link_code or item_code, plus UOM and Qty.",
    "Qty is the quantity you counted. Use 0 when the shelf is empty.",
    "A blank Qty is skipped.",
    "The document date and store come from the stock take screen.",
    "Item description is for reading only.",
  ];
  if (batchOn) {
    lines.push("batch_no must already exist for that item. Leave it blank to count No Batch.");
    lines.push("expiry_date is for reading. The stock take keeps the expiry stored on the batch.");
  }
  return lines;
}

export function createStockTakeTemplateWorkbook(batchOn) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Stock Take");
  const columns = stockTakeTemplateColumns(batchOn);
  columns.forEach((name, index) => {
    const cell = sheet.getCell(1, index + 1);
    cell.value = stockTakeTemplateHeader(name);
    sheet.getColumn(index + 1).width = Math.max(name.length + 4, 18);
  });
  const help = workbook.addWorksheet("How to fill");
  stockTakeTemplateInstructions(batchOn).forEach((line, index) => {
    help.getCell(index + 1, 1).value = line;
  });
  help.getColumn(1).width = 96;
  return workbook;
}

export async function downloadStockTakeTemplate(batchOn) {
  const workbook = createStockTakeTemplateWorkbook(batchOn);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "stock-take-import-template.xlsx";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
