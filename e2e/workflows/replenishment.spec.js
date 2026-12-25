import { test, expect } from "@playwright/test";
import { loginAsTestUser } from "../helpers/auth.js";
import { waitForAppReady } from "../helpers/screenshots.js";

/**
 * Replenishment — list loads on open for the login site (read-only, no PR posted).
 */
test.describe("UAT — Replenishment", () => {
  test("opens the login-site list without a search step", async ({ page }) => {
    test.setTimeout(5 * 60_000);

    await loginAsTestUser(page);
    await page.goto("/replenishment-report");
    await page.getByRole("heading", { name: /Replenishment/i }).waitFor({ state: "visible" });
    await waitForAppReady(page);

    await expect(page.getByRole("button", { name: /Generate Purchase Requisition/i })).toBeVisible({
      timeout: 90_000,
    });

    const emptyState = page.getByText(/No items below reorder level for this site/i);
    const listTable = page.getByText(/Replenishment list/i);
    await Promise.race([
      emptyState.waitFor({ state: "visible", timeout: 90_000 }),
      listTable.waitFor({ state: "visible", timeout: 90_000 }),
    ]);

    if (!(await emptyState.isVisible().catch(() => false))) {
      await expect(page.getByText(/Showing \d+–\d+ of \d+/)).toBeVisible();
    }

    const generateButton = page.getByRole("button", {
      name: /Generate Purchase Requisition/i,
    });
    if (await generateButton.isEnabled()) {
      await expect(page.getByRole("columnheader", { name: "Shortfall" })).toBeVisible();
      const requestQtyInput = page.getByLabel(/Request Qty /i).first();
      await expect(requestQtyInput).toBeVisible();
      await expect(requestQtyInput).toHaveValue("");

      await generateButton.click();
      await expect(page.getByText(/Enter Request Qty for /i)).toBeVisible();
      await expect(
        page.getByRole("dialog", { name: /Confirm Purchase Requisition/i })
      ).toHaveCount(0);

      await page.getByLabel("Select all lines").click();
      const firstRowCheckbox = page.getByRole("checkbox", { name: /Select /i }).nth(1);
      await firstRowCheckbox.click();
      await requestQtyInput.fill("12");

      await generateButton.click();
      const previewDialog = page.getByRole("dialog", {
        name: /Confirm Purchase Requisition/i,
      });
      await expect(previewDialog).toBeVisible();
      await expect(previewDialog.getByText("Request To", { exact: true })).toBeVisible();
      await expect(previewDialog.getByText(/Total Request Qty/i)).toBeVisible();
      await expect(
        previewDialog.getByRole("cell", { name: "12", exact: true }).first()
      ).toBeVisible();
      await previewDialog.getByRole("button", { name: /^Cancel$/i }).click();
      await expect(previewDialog).toHaveCount(0);
      await expect(page).toHaveURL(/replenishment-report/);
    }
  });
});
