/**
 * Stock take that empties one batch and moves that quantity onto another.
 * Total counted stays equal to on-hand. Item 11600225 at ZE01.
 * Restores the original batch quantities after the check.
 */
import { test, expect } from "@playwright/test";
import { loginAsTestUser } from "../helpers/auth.js";
import { clickStockTakePost } from "../helpers/stockTake.js";

const ITEM = "11600225";
const API = process.env.E2E_API_BASE_URL || "https://zenthtrain.beautecloud.com/lb/api";
const SITE = "ZE01";

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

async function stockSnapshot() {
  const batches = await getJson(
    `${API}/ItemBatches?filter=${encodeURIComponent(
      JSON.stringify({
        where: { and: [{ itemCode: ITEM }, { siteCode: SITE }, { uom: "BOTTLE" }] },
      })
    )}`
  );
  const onRows = await getJson(
    `${API}/Itemonqties?filter=${encodeURIComponent(
      JSON.stringify({
        where: { and: [{ itemcode: `${ITEM}0000` }, { sitecode: SITE }, { uom: "BOTTLE" }] },
      })
    )}`
  );
  const lines = (Array.isArray(batches) ? batches : []).map((row) => ({
    batchNo: String(row.batchNo || "").trim(),
    qty: Number(row.qty) || 0,
    expDate: row.expDate || null,
  }));
  const batchSum = lines.reduce((sum, row) => sum + row.qty, 0);
  const balances = (Array.isArray(onRows) ? onRows : []).map((row) => Number(row.trnBalqty) || 0);
  return { lines, batchSum, balances };
}

function labelOf(batchNo) {
  return batchNo ? batchNo : "No Batch";
}

test("empty one batch of 11600225 and keep the item total", async ({ page }) => {
  test.setTimeout(240_000);
  const before = await stockSnapshot();
  console.log("BEFORE", JSON.stringify(before));
  const named = before.lines.filter((row) => row.batchNo && row.qty > 0);
  expect(named.length, "need two named batches with stock").toBeGreaterThanOrEqual(2);

  const source = [...named].sort((a, b) => a.qty - b.qty)[0];
  const dest = [...named].sort((a, b) => b.qty - a.qty)[0];
  expect(source.batchNo).not.toBe(dest.batchNo);

  const countedByBatch = new Map(before.lines.map((row) => [labelOf(row.batchNo), row.qty]));
  countedByBatch.set(labelOf(source.batchNo), 0);
  countedByBatch.set(labelOf(dest.batchNo), dest.qty + source.qty);
  const countedTotal = [...countedByBatch.values()].reduce((sum, qty) => sum + qty, 0);
  expect(countedTotal).toBe(before.batchSum);

  await loginAsTestUser(page, { siteCode: SITE });
  const docNo = await postBatchCount(page, {
    remark: "ST11600225E",
    countedTotal,
    countedByBatch,
  });

  const line = await documentLine(docNo);
  console.log("DOC", JSON.stringify(line));
  const after = await stockSnapshot();
  console.log("AFTER", JSON.stringify(after));

  expect(Number(line.docQty), "counted qty").toBe(countedTotal);
  expect(Number(line.docTtlqty), "system qty on the stock take").toBe(countedTotal);
  expect(Number(line.docQty) - Number(line.docTtlqty), "print variance").toBe(0);
  expect(String(line.ordMemo2 || "")).toContain(`${source.batchNo}:0`);
  expect(String(line.ordMemo2 || "")).toContain(`${dest.batchNo}:${dest.qty + source.qty}`);

  const afterByBatch = new Map(after.lines.map((row) => [labelOf(row.batchNo), row.qty]));
  expect(afterByBatch.get(labelOf(source.batchNo)) || 0, `${source.batchNo} emptied`).toBe(0);
  expect(afterByBatch.get(labelOf(dest.batchNo)), `${dest.batchNo} received the moved qty`).toBe(
    dest.qty + source.qty
  );
  for (const row of before.lines) {
    const name = labelOf(row.batchNo);
    if (name === labelOf(source.batchNo) || name === labelOf(dest.batchNo)) continue;
    expect(afterByBatch.get(name) || 0, `${name} unchanged`).toBe(row.qty);
  }
  expect(after.batchSum, "batch total").toBe(before.batchSum);
  for (const balance of after.balances) {
    expect(balance, "item on hand").toBe(before.batchSum);
  }

  const restore = new Map(before.lines.map((row) => [labelOf(row.batchNo), row.qty]));
  const restoreDoc = await postBatchCount(page, {
    remark: "ST11600225R",
    countedTotal: before.batchSum,
    countedByBatch: restore,
  });
  const restored = await stockSnapshot();
  console.log("RESTORED", restoreDoc, JSON.stringify(restored));
  const restoredByBatch = new Map(restored.lines.map((row) => [labelOf(row.batchNo), row.qty]));
  for (const row of before.lines) {
    expect(restoredByBatch.get(labelOf(row.batchNo)) || 0).toBe(row.qty);
  }
  expect(restored.batchSum).toBe(before.batchSum);
});

async function postBatchCount(page, { remark, countedTotal, countedByBatch }) {
  await page.goto("/stock-take/add");
  await page.getByRole("heading", { name: /Add Stock Take/i }).waitFor({ timeout: 45_000 });
  await page.getByPlaceholder("Enter remarks").fill(remark);

  const search = page.getByPlaceholder("Search items...");
  await search.fill(ITEM);
  await page.waitForTimeout(1800);
  const table = page.locator("table").first();
  const itemRow = table.locator("tbody tr").filter({ hasText: ITEM }).filter({ hasText: "BOTTLE" }).first();
  await itemRow.waitFor({ timeout: 30_000 });
  await itemRow.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: /^Next$/i }).click();

  await page.getByText(/Step 2:\s*Enter Quantities/i).waitFor({ timeout: 45_000 });
  const step2Row = page.locator("tbody tr").filter({ hasText: ITEM }).first();
  await step2Row.waitFor({ timeout: 20_000 });
  const onHand = Number((await step2Row.locator("td").nth(4).innerText()).replace(/,/g, "")) || 0;
  expect(onHand, "sheet on hand").toBe(countedTotal);

  const qtyInput = step2Row.locator("td").nth(3).locator("input").first();
  await qtyInput.fill(String(countedTotal));
  await qtyInput.blur();

  await step2Row.getByRole("button", { name: /Select Batch|Edit Batch/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Available Batches").waitFor({ timeout: 20_000 });
  await expect(dialog.getByText("Loading batches")).toBeHidden({ timeout: 20_000 });

  const rows = dialog.locator("tbody tr");
  const rowCount = await rows.count();
  expect(rowCount).toBeGreaterThan(0);
  for (let i = 0; i < rowCount; i += 1) {
    const row = rows.nth(i);
    const batch = (await row.locator("td").nth(1).innerText()).trim();
    const input = row.locator("td").nth(3).locator("input");
    if (!(await input.count())) continue;
    const counted = countedByBatch.has(batch) ? countedByBatch.get(batch) : 0;
    await input.fill(String(counted));
    await input.blur();
  }

  await dialog.getByRole("button", { name: /^Confirm$/i }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  await clickStockTakePost(page);

  const headers = await getJson(
    `${API}/StkMovdocHdrs?filter=${encodeURIComponent(
      JSON.stringify({
        where: { and: [{ docRemk1: remark }, { storeNo: SITE }] },
        order: "docNo DESC",
        limit: 1,
      })
    )}`
  );
  const docNo = headers?.[0]?.docNo;
  expect(docNo, `stock take ${remark}`).toBeTruthy();
  return docNo;
}

async function documentLine(docNo) {
  const lines = await getJson(
    `${API}/StkMovdocDtls?filter=${encodeURIComponent(
      JSON.stringify({ where: { docNo } })
    )}`
  );
  const line = (Array.isArray(lines) ? lines : []).find((row) =>
    String(row.itemcode || "").startsWith(ITEM)
  );
  expect(line, `detail for ${docNo}`).toBeTruthy();
  return line;
}
