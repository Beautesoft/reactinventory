import moment from "moment-timezone";

const roundMoney = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return parseFloat(n.toFixed(2));
};

/** Same HQ-supplier rule as PR approval: code HQ, "(HQ)", or the word HQ. */
export function isHqSupplier(suppCode) {
  const s = String(suppCode ?? "").trim();
  if (!s) return false;
  if (s === "HQ") return true;
  return /\(HQ\)/i.test(s) || /\bHQ\b/i.test(s);
}

export const catalogItemCode = (code) =>
  String(code || "")
    .trim()
    .replace(/0000$/, "");

export const replenishmentRowKey = (row) =>
  `${catalogItemCode(row?.ItemCode)}|${String(row?.UomCode || row?.UOM || "").trim()}`;

export const REPLENISHMENT_PAGE_SIZE = 10;

export function paginateReplenishmentRows(
  rows,
  page,
  pageSize = REPLENISHMENT_PAGE_SIZE
) {
  const list = Array.isArray(rows) ? rows : [];
  const size = Math.max(1, Number(pageSize) || REPLENISHMENT_PAGE_SIZE);
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const currentPage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (currentPage - 1) * size;

  return {
    page: currentPage,
    pageSize: size,
    total,
    totalPages,
    from: total === 0 ? 0 : start + 1,
    to: Math.min(start + size, total),
    rows: list.slice(start, start + size),
  };
}

export function toArray(response) {
  if (Array.isArray(response?.result)) return response.result;
  if (Array.isArray(response?.data)) return response.data;
  if (Array.isArray(response)) return response;
  return [];
}

export function matchesReplenishmentFilters(stock, invItem, filters = {}) {
  const deptValues = (filters.departments || []).map((d) => String(d.value));
  const brandValues = (filters.brands || []).map((b) => String(b.value));
  const rangeValues = (filters.ranges || []).map((r) => String(r.value));
  const itemQuery = String(filters.itemQuery || "")
    .trim()
    .toLowerCase();

  if (deptValues.length > 0 && !deptValues.includes(String(stock.itemDept ?? ""))) {
    return false;
  }
  if (brandValues.length > 0 && !brandValues.includes(String(stock.itemBrand ?? ""))) {
    return false;
  }
  if (rangeValues.length > 0 && !rangeValues.includes(String(stock.itemRange ?? ""))) {
    return false;
  }
  if (!filters.showInactive && stock.itemIsactive === false) {
    return false;
  }
  if (itemQuery) {
    const haystack = [
      stock.itemCode,
      invItem?.stockCode,
      invItem?.itemcode,
      stock.itemName,
      stock.itemDesc,
      invItem?.stockName,
    ]
      .map((value) => String(value || "").toLowerCase())
      .join(" ");
    if (!haystack.includes(itemQuery)) return false;
  }
  return true;
}

export function buildReorderStockMap(reorderStocks, filters) {
  const stockByCode = new Map();
  for (const stock of reorderStocks || []) {
    if (!stock?.itemCode) continue;
    if (!matchesReplenishmentFilters(stock, null, { ...filters, itemQuery: "" })) {
      continue;
    }
    const minQty = Number(stock.reorderMinqty);
    if (!Number.isFinite(minQty) || minQty <= 0) continue;
    const key = catalogItemCode(stock.itemCode);
    if (key) stockByCode.set(key, stock);
  }
  return stockByCode;
}

export function buildReplenishmentRows({
  siteCode,
  siteLabel,
  invResponse,
  stockByCode,
  filters,
  deptDescByCode,
  brandDescByCode,
  rangeDescByCode,
  primaryUomByItem,
  resolveCodeDesc,
}) {
  const invItems = Array.isArray(invResponse?.result)
    ? invResponse.result
    : toArray(invResponse);
  const rows = [];

  for (const item of invItems) {
    const itemCode = catalogItemCode(item.stockCode || item.itemcode);
    const stock = stockByCode.get(itemCode);
    if (!stock) continue;
    if (!matchesReplenishmentFilters(stock, item, filters)) continue;

    const parsedQty = Number(item.quantity);
    const onHand = Number.isFinite(parsedQty) ? parsedQty : 0;
    const reorderMin = Number(stock.reorderMinqty) || 0;
    if (onHand > reorderMin) continue;

    const shortfall = Math.max(0, reorderMin - onHand);
    const uomCode = String(item.uom || "").trim();
    const fallbackUom =
      primaryUomByItem?.get(itemCode) ||
      primaryUomByItem?.get(String(stock.itemCode || "").trim()) ||
      stock.itemUom ||
      "";
    const resolvedUom = uomCode || fallbackUom || "";

    rows.push({
      Outlet: siteLabel || siteCode,
      SiteCode: siteCode,
      ItemCode: item.stockCode || stock.itemCode,
      ItemName: item.stockName || stock.itemName || stock.itemDesc || "",
      DeptCode: item.DeptCode || stock.itemDept || "",
      BrandCode: item.BrandCode || stock.itemBrand || "",
      RangeCode: item.RangeCode || stock.itemRange || "",
      Dept:
        item.Department ||
        resolveCodeDesc?.(deptDescByCode, item.DeptCode || stock.itemDept) ||
        "",
      Brand:
        item.Brand ||
        resolveCodeDesc?.(brandDescByCode, item.BrandCode || stock.itemBrand) ||
        "",
      Ranges:
        item.Range ||
        resolveCodeDesc?.(rangeDescByCode, item.RangeCode || stock.itemRange) ||
        "",
      UomCode: resolvedUom,
      UOM: resolvedUom || item.uomDescription || "-",
      Price: roundMoney(Number(item.Price) || Number(item.Cost) || 0),
      OnHand: onHand,
      ReorderMin: reorderMin,
      Shortfall: shortfall,
      SuggestedQty: shortfall,
      RequestQty: "",
      Supplier: stock.itemSupp || "",
      Active: stock.itemIsactive !== false ? "Yes" : "No",
      Status: onHand <= 0 ? "Critical" : "Low",
    });
  }

  rows.sort((a, b) => {
    const itemCmp = String(a.ItemCode).localeCompare(String(b.ItemCode));
    if (itemCmp !== 0) return itemCmp;
    return String(a.UOM).localeCompare(String(b.UOM));
  });

  return rows;
}

export function replenishmentRequestQty(row) {
  const raw = row?.RequestQty;
  if (raw === "" || raw === null || raw === undefined) {
    return 0;
  }
  const qty = Number(raw);
  return Number.isFinite(qty) ? qty : 0;
}

export function selectableReplenishmentRows(rows, selectedKeys) {
  const selected = selectedKeys instanceof Set ? selectedKeys : new Set(selectedKeys || []);
  return (rows || []).filter((row) => selected.has(replenishmentRowKey(row)));
}

export function supplierOptionsForReplenishment(supplies, { isHq }) {
  const options = (supplies || [])
    .filter((item) => item?.splyCode)
    .map((item) => ({
      label: item.supplydesc || item.splyCode,
      value: item.splyCode,
    }));

  if (isHq) {
    return options.filter(
      (item) => item.value !== "HQ" && !isHqSupplier(item.value) && !isHqSupplier(item.label)
    );
  }

  return [{ label: "HQ Warehouse", value: "HQ" }, ...options];
}

export function resolveReplenishmentSupplier({ isHq, supplierCode, supplierOptions }) {
  if (!isHq) {
    return { suppCode: "HQ", supplierName: "HQ Warehouse" };
  }

  const code = String(supplierCode || "").trim();
  if (!code) {
    throw new Error("Please select a supplier");
  }
  if (isHqSupplier(code)) {
    throw new Error("HQ cannot request from HQ Warehouse. Select an external supplier.");
  }

  const match = (supplierOptions || []).find((item) => item.value === code);
  return {
    suppCode: code,
    supplierName: match?.label || code,
  };
}

export function buildPrLinesFromReplenishment(rows, { reqNo, siteCode }) {
  return (rows || []).map((row, index) => {
    const qty = replenishmentRequestQty(row);
    const price = roundMoney(row.Price);
    const uom = String(row.UomCode || row.UOM || "").trim();
    const amount = roundMoney(qty * price);

    return {
      reqNo: reqNo || "",
      itemsiteCode: siteCode,
      status: "Active",
      reqdItemcode: row.ItemCode,
      reqdItemdesc: row.ItemName,
      reqdItemprice: price,
      reqdQty: qty,
      reqAppqty: null,
      reqdFocqty: 0,
      reqdTtlqty: qty,
      reqdPrice: price,
      reqdDiscper: 0,
      reqdDiscamt: 0,
      reqdAmt: amount,
      reqdRecqty: 0,
      reqdCancelqty: 0,
      reqdOutqty: qty,
      reqdDate: moment().format("YYYY-MM-DD"),
      reqdTime: moment().format("HH:mm:ss"),
      syncGuid: "D6358EAD-46E0-406A-8118-7F2DE6C6A4B2",
      syncClientindex: "",
      syncLstupd: "",
      syncClientindexstring: "",
      brandcode: row.BrandCode || "",
      brandname: row.Brand || "",
      linenumber: index + 1,
      poststatus: "0",
      reqId: "",
      RunningNo: "",
      docUom: uom,
      docBatchNo: "",
      docExpdate: "",
      ordMemo4: "",
      itemRemark: "",
      itemRemark1: `fefo${uom ? `-${uom}` : ""}`,
      itemRemark2: "",
    };
  });
}

export function buildPrHeaderFromReplenishment({
  userDetails,
  supplier,
  lines,
  reqStatus = "Posted",
}) {
  const totalQty = (lines || []).reduce((sum, line) => sum + (Number(line.reqdQty) || 0), 0);
  const totalAmt = roundMoney(
    (lines || []).reduce((sum, line) => sum + (Number(line.reqdAmt) || 0), 0)
  );

  return {
    reqNo: "",
    itemsiteCode: userDetails?.siteCode || "",
    suppCode: supplier.suppCode,
    reqRef: "REPLENISH",
    reqUser: userDetails?.username || "",
    reqDate: moment().format("YYYY-MM-DD"),
    reqStatus,
    reqTtqty: totalQty,
    reqTtfoc: 0,
    reqTtdisc: 0,
    reqTtamt: totalAmt,
    reqAttn: "",
    reqRemk1: "Created from Replenishment",
    reqRemk2: "",
    supplierName: supplier.supplierName,
    expectedDeliveryDate: "",
    reqBname: "",
    reqBaddr1: "",
    reqBaddr2: "",
    reqBaddr3: "",
    reqBpostcode: "",
    reqBstate: "",
    reqBcity: "",
    reqBcountry: "",
    reqDaddr1: "",
    reqDaddr2: "",
    reqDaddr3: "",
    reqDpostcode: "",
    reqDstate: "",
    reqDcity: "",
    reqDcountry: "",
    reqCancelqty: 0,
    reqRecstatus: "",
    reqRecexpect: "",
    reqRecttl: 0,
    reqTime: moment().format("HH:mm:ss"),
  };
}

export function buildReplenishmentPreview({
  siteLabel,
  siteCode,
  supplier,
  selectedRows,
}) {
  const lines = (selectedRows || []).map((row) => ({
    ItemCode: row.ItemCode,
    ItemName: row.ItemName,
    UOM: row.UOM || row.UomCode || "-",
    OnHand: Number(row.OnHand) || 0,
    ReorderMin: Number(row.ReorderMin) || 0,
    RequestQty: replenishmentRequestQty(row),
    Status: row.Status || "",
  }));
  const totalQty = lines.reduce((sum, line) => sum + line.RequestQty, 0);

  return {
    site: siteLabel || siteCode || "",
    requestTo: supplier?.supplierName || supplier?.suppCode || "",
    lines,
    lineCount: lines.length,
    totalQty,
  };
}

export function validateReplenishmentGenerate({
  isHq,
  supplierCode,
  selectedRows,
}) {
  if (!selectedRows || selectedRows.length === 0) {
    return "Select at least one line";
  }
  for (const row of selectedRows) {
    const raw = row?.RequestQty;
    if (raw === "" || raw === null || raw === undefined) {
      return `Enter Request Qty for ${row.ItemCode || "the selected item"}`;
    }
    const qty = Number(raw);
    if (!Number.isFinite(qty) || qty <= 0) {
      return `Request Qty must be greater than 0 for ${row.ItemCode || "the selected item"}`;
    }
    if (row?.allowDecimalQty !== true && !Number.isInteger(qty)) {
      const uom = row.UOM || row.UomCode || "";
      return uom
        ? `Quantity must be a whole number for UOM ${uom}`
        : "Quantity must be a whole number";
    }
  }
  if (isHq && !String(supplierCode || "").trim()) {
    return "Please select a supplier";
  }
  if (isHq && isHqSupplier(supplierCode)) {
    return "HQ cannot request from HQ Warehouse. Select an external supplier.";
  }
  return "";
}
