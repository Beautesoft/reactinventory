/**
 * Inventorylogs row. createdDate is a date; put the clock time in logMsg.
 * itemCode stays null on a document-level line.
 */
export function buildInventoryLog(entry = {}) {
  const rawDate = entry.createdDate
    ? String(entry.createdDate)
    : new Date().toISOString();
  return {
    trnDocNo: String(entry.trnDocNo || "").trim(),
    itemCode:
      entry.itemCode == null || String(entry.itemCode).trim() === ""
        ? null
        : String(entry.itemCode),
    loginUser: String(entry.loginUser || "SYSTEM").trim() || "SYSTEM",
    siteCode: String(entry.siteCode || "").trim(),
    logMsg: String(entry.logMsg || "").trim(),
    createdDate: rawDate.slice(0, 10),
  };
}

/** Save one stage row. The poster is injected so a failed log never changes the stock post. */
export async function saveInventoryLog(entry, post) {
  const row = buildInventoryLog(entry);
  if (!row.trnDocNo || !row.logMsg || typeof post !== "function") return null;
  try {
    await post("Inventorylogs", row);
    return row;
  } catch (err) {
    console.error("Inventorylogs write failed", err);
    return null;
  }
}

export async function writeInventoryLog(entry) {
  const { default: apiService } = await import("@/services/apiService");
  return saveInventoryLog(entry, (path, body) => apiService.post(path, body));
}

function shown(value) {
  return value == null || value === "" ? "" : String(value);
}

function responseBody(response) {
  if (response?.result && typeof response.result === "object" && !Array.isArray(response.result)) {
    return response.result;
  }
  return response && typeof response === "object" ? response : {};
}

/** Payload sent to ItemBatches next to the id and quantity that came back. */
export function batchExchangeMessage(payload = {}, response, error) {
  const sent = `ItemBatches sent ${shown(payload.itemcode || payload.itemCode)} ${shown(payload.sitecode || payload.siteCode)} ${shown(payload.uom)} qty ${shown(payload.qty)}`;
  if (error) return `${sent}: ${error?.message || error}`;
  const body = responseBody(response);
  return `${sent} -> id ${shown(body.id)} qty ${shown(body.qty)} batch "${shown(body.batchNo)}"`;
}

/** One posted Stktrn line next to the id, quantity, and balance that came back. */
export function stktrnExchangeMessage(sent = {}, response, error) {
  const line = `Stktrn sent ${shown(sent.itemcode)} ${shown(sent.storeNo)} ${shown(sent.itemUom)} qty ${shown(sent.trnQty)} bal ${shown(sent.trnBalqty)}`;
  if (error) return `${line}: ${error?.message || error}`;
  const body = response || {};
  return `${line} -> id ${shown(body.id)} qty ${shown(body.trnQty)} bal ${shown(body.trnBalqty)}`;
}

function sameStktrnLine(row, sent) {
  return (
    row &&
    row.itemcode === sent?.itemcode &&
    row.itemUom === sent?.itemUom &&
    (row.storeNo == null || sent?.storeNo == null || row.storeNo === sent.storeNo)
  );
}

/** Pair a sent line with its response. Same item and UOM on two lines keep their own row. */
export function matchStktrnResponse(sent, response, index, usedIndexes) {
  const list = Array.isArray(response)
    ? response
    : response && (response.id != null || response.itemcode)
      ? [response]
      : [];
  const atIndex = list[index];
  if (sameStktrnLine(atIndex, sent) && !usedIndexes?.has(index)) {
    usedIndexes?.add(index);
    return atIndex;
  }
  const foundIndex = list.findIndex(
    (row, i) => !usedIndexes?.has(i) && sameStktrnLine(row, sent)
  );
  if (foundIndex >= 0) {
    usedIndexes?.add(foundIndex);
    return list[foundIndex];
  }
  if (atIndex && !usedIndexes?.has(index)) {
    usedIndexes?.add(index);
    return atIndex;
  }
  return null;
}

/** One Inventorylogs row per Stktrn line. A thrown post is logged, then the caller still sees the error. */
export async function logStktrnPost({
  trnDocNo,
  loginUser,
  siteCode,
  sent,
  response,
  error,
} = {}) {
  const lines = Array.isArray(sent) ? sent : sent ? [sent] : [];
  const usedIndexes = new Set();
  for (let i = 0; i < lines.length; i++) {
    const row = lines[i] || {};
    const matched = error ? null : matchStktrnResponse(row, response, i, usedIndexes);
    await writeInventoryLog({
      trnDocNo: trnDocNo || row.trnDocno,
      itemCode: row.itemcode,
      loginUser,
      siteCode: siteCode || row.storeNo,
      logMsg: stktrnExchangeMessage(row, matched, error),
    });
  }
}
