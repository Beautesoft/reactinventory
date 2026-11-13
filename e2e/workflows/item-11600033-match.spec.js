/**
 * UI check: 11600033 starts matched. Receive two batches, transfer 3, confirm balance equals batches.
 */
import { test, expect } from "@playwright/test";
import { loginAsTestUser } from "../helpers/auth.js";
import { clickGrnPost, makeE2eRef } from "../helpers/grn.js";
import { clickSaveOrPost } from "../helpers/stockDoc.js";

const ITEM = "11600033";
const API = process.env.E2E_API_BASE_URL || "https://zenthtrain.beautecloud.com/lb/api";

async function stockSnapshot() {
  const [batches, onRows] = await Promise.all([
    fetch(
      `${API}/ItemBatches?filter=${encodeURIComponent(
        JSON.stringify({
          where: { and: [{ itemCode: ITEM }, { siteCode: "ZE01" }] },
          fields: { batchNo: true, qty: true },
        })
      )}`
    ).then((r) => r.json()),
    fetch(
      `${API}/Itemonqties?filter=${encodeURIComponent(
        JSON.stringify({
          where: { and: [{ itemcode: `${ITEM}0000` }, { sitecode: "ZE01" }] },
          fields: { trnBalqty: true },
          limit: 1,
        })
      )}`
    ).then((r) => r.json()),
  ]);
  const lines = (Array.isArray(batches) ? batches : []).map((b) => ({
    batchNo: String(b.batchNo || "").trim() || "(blank)",
    qty: Number(b.qty) || 0,
  }));
  const batchSum = lines.reduce((s, b) => s + b.qty, 0);
  const balance = Number(onRows?.[0]?.trnBalqty);
  return { balance, batchSum, lines, matched: balance === batchSum };
}

async function fillGrnHeader(page, ref) {
  await page.goto("/goods-receive-note/add");
  await page.getByRole("heading", { name: /Add Goods Receive Note/i }).waitFor({ timeout: 45_000 });
  await page.getByPlaceholder("Enter GR Ref 1").fill(ref);
  const supply = page.locator("div.space-y-2").filter({ hasText: "Supply No" }).first();
  await supply.getByRole("combobox").click();
  await page.getByRole("option").first().click();
  const delivery = page.locator("div.space-y-2").filter({ hasText: "Delivery Date" }).first();
  await delivery.locator('input[type="date"]').fill(new Date().toISOString().split("T")[0]);
  await page.getByPlaceholder("Enter term").fill("30");
  await page.getByPlaceholder("Enter remarks").fill("E2E 11600033 match");
  await page
    .locator("tbody tr")
    .filter({ hasNotText: /No items Found/i })
    .first()
    .waitFor({ timeout: 60_000 });
}

async function addGrnLine(page, qty) {
  await page
    .locator("tbody tr")
    .filter({ hasNotText: /No items Found/i })
    .first()
    .waitFor({ timeout: 60_000 });
  const search = page.getByPlaceholder("Search items...");
  await search.click();
  await search.fill("");
  await page.waitForTimeout(1200);
  await search.fill(ITEM);
  await page.waitForTimeout(1800);
  const row = page.locator("tbody tr").filter({ hasText: ITEM }).first();
  await row.waitFor({ timeout: 20_000 });
  const qtyInput = row.locator("input").first();
  await qtyInput.fill("");
  await qtyInput.fill(String(qty));
  await row.locator("td").last().locator("button").first().click();
  await page.getByText(/Item added to cart/i).first().waitFor({ timeout: 15_000 });
}

async function setCartBatch(page, rowIndex, batchNo) {
  const cart = page.locator("table").filter({ hasText: "Item Code" }).last();
  await cart.locator("tbody tr").nth(rowIndex).locator("button").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await dialog.getByText(/Loading batches/i).waitFor({ state: "hidden", timeout: 20_000 }).catch(() => {});
  const useExisting = dialog.locator("#useExisting");
  if (await useExisting.isChecked().catch(() => false)) {
    await dialog.locator('label[for="useExisting"]').click();
    await page.waitForTimeout(300);
  }
  const input = dialog.getByPlaceholder(/Enter new batch number/i);
  await input.click();
  await input.fill("");
  await input.pressSequentially(batchNo, { delay: 20 });
  await dialog.getByRole("button", { name: /^Save Changes$/i }).click();
  await dialog.waitFor({ state: "hidden", timeout: 20_000 });
}

async function postFefoGto(page, { ref, qty }) {
  await page.goto("/goods-transfer-out/add");
  await page.getByRole("heading", { name: /Add Goods Transfer Out/i }).waitFor({ timeout: 45_000 });
  await page.locator("tbody tr").filter({ hasNotText: /No items Found/i }).first().waitFor({ timeout: 60_000 });
  await page.getByPlaceholder("Enter GR Ref 1").fill(ref);
  const toStore = page.locator("div.space-y-2").filter({ hasText: "To Store" }).first();
  await toStore.getByRole("combobox").click();
  await page.getByRole("option", { name: /BeautySalon HQ/i }).click();
  await page.getByPlaceholder("Enter remarks").fill("E2E 11600033 transfer 3");
  await page.locator("tbody tr").filter({ hasNotText: /No items Found/i }).first().waitFor({ timeout: 60_000 });
  const search = page.getByPlaceholder("Search items...");
  await search.fill("");
  await page.waitForTimeout(1200);
  await search.fill(ITEM);
  await page.waitForTimeout(1800);
  const itemRow = page.locator("tbody tr").filter({ hasText: ITEM }).first();
  await itemRow.waitFor({ timeout: 20_000 });
  await itemRow.locator("input").first().fill(String(qty));
  await itemRow.locator("td").last().locator("button").first().click();
  await page.getByText(/Item added to cart/i).first().waitFor({ timeout: 15_000 });
  await clickSaveOrPost(page, "post", {
    listPath: "/goods-transfer-out",
    successRe: /Posted successfully|Created successfully/i,
    errorRe: /Failed to (post|create|update)/i,
  });
}

test("11600033 receive two batches then transfer, balance stays equal", async ({ page }) => {
  test.setTimeout(300_000);
  await loginAsTestUser(page, { siteCode: "ZE01" });

  const before = await stockSnapshot();
  console.log(JSON.stringify({ step: "before", ...before }));
  expect(before.matched, JSON.stringify(before)).toBe(true);

  const ref = makeE2eRef();
  await fillGrnHeader(page, ref);
  await addGrnLine(page, 6);
  await setCartBatch(page, 0, "C3301");
  await addGrnLine(page, 4);
  await setCartBatch(page, 1, "C3302");
  await clickGrnPost(page);

  const afterGrn = await stockSnapshot();
  console.log(JSON.stringify({ step: "after GRN C3301=6 C3302=4", ...afterGrn }));
  expect(afterGrn.matched).toBe(true);
  expect(afterGrn.balance).toBe(before.balance + 10);
  expect(afterGrn.lines.find((l) => l.batchNo === "C3301")?.qty).toBe(6);
  expect(afterGrn.lines.find((l) => l.batchNo === "C3302")?.qty).toBe(4);

  await postFefoGto(page, { ref: `${ref}-GTO`, qty: 3 });
  const afterGto = await stockSnapshot();
  console.log(JSON.stringify({ step: "after GTO 3", ...afterGto }));
  expect(afterGto.matched).toBe(true);
  expect(afterGto.balance).toBe(afterGrn.balance - 3);
  expect(afterGto.batchSum).toBe(afterGto.balance);
});
