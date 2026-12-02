/**
 * Stock take Excel import fills Step 2 and does not save or post.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { test, expect } from "@playwright/test";
import * as XLSX from "xlsx";
import { loginAsTestUser } from "../helpers/auth.js";
import { waitForAppReady } from "../helpers/screenshots.js";

test("stock take excel import fills the count and does not save", async ({ page }) => {
  test.setTimeout(180_000);
  await loginAsTestUser(page);
  await page.goto("/stock-take/add");
  await page.getByRole("heading", { name: "Add Stock Take" }).waitFor({ state: "visible" });
  await waitForAppReady(page);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download template" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("stock-take-import-template.xlsx");
  const templatePath = path.join(os.tmpdir(), "stock-take-template-check.xlsx");
  await download.saveAs(templatePath);
  const ExcelJS = (await import("exceljs")).default;
  const template = new ExcelJS.Workbook();
  await template.xlsx.readFile(templatePath);
  const header = template.getWorksheet("Stock Take").getRow(1);
  const headerText = (cell) =>
    typeof cell.value === "string"
      ? cell.value
      : (cell.value?.richText || []).map((part) => part.text).join("");
  expect(headerText(header.getCell(1))).toBe("link_code*");
  expect(header.getCell(1).value.richText[1].font.color.argb).toBe("FFFF0000");
  expect(headerText(header.getCell(2))).toBe("item_code*");
  expect(header.getCell(2).value.richText[1].font.color.argb).toBe("FFFF0000");
  expect(headerText(header.getCell(3))).toBe("item_description");
  expect(headerText(header.getCell(4))).toBe("UOM*");
  expect(header.getCell(4).value.richText[1].font.color.argb).toBe("FFFF0000");
  expect(headerText(header.getCell(5))).toBe("Qty*");
  expect(header.getCell(5).value.richText[1].font.color.argb).toBe("FFFF0000");
  fs.unlinkSync(templatePath);

  const firstRow = page.locator("table tbody tr").first();
  await firstRow.waitFor({ state: "visible", timeout: 45_000 });
  const itemCode = (await firstRow.locator("td").nth(1).innerText()).trim();
  const uom = (await firstRow.locator("td").nth(3).innerText()).trim();
  expect(itemCode).not.toBe("-");
  expect(itemCode).not.toBe("");
  expect(uom).not.toBe("-");

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet([
      ["item_code", "UOM", "Qty"],
      [itemCode, uom, 1],
      ["NO-SUCH-ITEM", uom, 2],
    ]),
    "Stock Take"
  );
  const file = path.join(os.tmpdir(), "stock-take-import-check.xlsx");
  XLSX.writeFile(workbook, file);

  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.getByText("1 line ready on the stock take.")).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText(/Row \d+: No matching item for this code and UOM/)).toBeVisible();
  await page.locator('[data-slot="button"]').filter({ hasText: /^Close$/ }).click();

  await expect(page.getByRole("heading", { name: "Step 2: Enter Quantities" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
  const countSheet = page.locator("table").last();
  await expect(countSheet.getByText(itemCode, { exact: true }).first()).toBeVisible();
  await expect(countSheet.locator('input[min="0"]')).toHaveValue("1");

  fs.unlinkSync(file);
});
