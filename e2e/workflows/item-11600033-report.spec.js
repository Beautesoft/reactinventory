/** Open the Stock Balance report for 11600033 and save a screenshot. Read only. */
import { test, expect } from "@playwright/test";
import path from "path";
import { loginAsTestUser } from "../helpers/auth.js";

test("screenshot stock balance for 11600033", async ({ page }) => {
  test.setTimeout(180_000);
  await loginAsTestUser(page, { siteCode: "ZE01" });
  await page.goto("/stock-balance");
  await page.getByRole("button", { name: "Generate Report" }).waitFor({ timeout: 45_000 });

  const site = page.getByPlaceholder("Select sites...");
  await site.click();
  await site.fill("Kota Damansara");
  await page.locator("[cmdk-item]").filter({ hasText: "Kota Damansara" }).first().click();
  await expect(page.getByRole("button", { name: /Remove BeautySalon \(Kota Damansara\)/i })).toBeVisible();

  const item = page.getByPlaceholder("Select items...");
  await item.click();
  await item.fill("MILD CLEANSER");
  await page.locator("[cmdk-item]").filter({ hasText: /AVD MILD CLEANSER/i }).first().click();
  await expect(page.getByRole("button", { name: /Remove AVD MILD CLEANSER/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("heading", { name: "Stock Balance Report" }).click();

  await page.locator("#showBatchDetails").click();
  const responsePromise = page.waitForResponse(
    (res) => res.url().includes("webInventory_StockBalance"),
    { timeout: 90_000 }
  );
  await page.getByRole("button", { name: "Generate Report" }).click();
  const response = await responsePromise;
  const body = await response.text();
  console.log(JSON.stringify({ status: response.status(), body: body.slice(0, 500) }));
  await expect(page.getByText(/Report Results|No items found/i).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("11600033").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("C3302").first()).toBeVisible();

  const row = page.getByText("C3302").first();
  await row.scrollIntoViewIfNeeded();
  const out = path.join("e2e", "reports", "11600033-ze01.png");
  await page.screenshot({ path: out, fullPage: true });
});
