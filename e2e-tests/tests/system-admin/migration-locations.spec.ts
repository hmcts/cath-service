import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { axeCheck } from "../../utils/axe-helper.js";
import { loginWithSSO } from "../../utils/sso-helpers.js";

const MAX_TABS_TO_DRY_RUN = 60;

function validateEnvVars() {
  const missing = ["SSO_TEST_SYSTEM_ADMIN_EMAIL", "SSO_TEST_SYSTEM_ADMIN_PASSWORD"].filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}.`);
  }
}

async function authenticateSystemAdmin(page: Page) {
  validateEnvVars();
  await page.goto("/system-admin-dashboard");
  if (page.url().includes("login.microsoftonline.com")) {
    await loginWithSSO(page, process.env.SSO_TEST_SYSTEM_ADMIN_EMAIL!, process.env.SSO_TEST_SYSTEM_ADMIN_PASSWORD!);
  }
  await page.waitForURL("**/system-admin-dashboard");
}

async function tabTo(page: Page, elementId: string): Promise<boolean> {
  for (let tab = 0; tab < MAX_TABS_TO_DRY_RUN; tab++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((id) => document.activeElement?.id === id, elementId)) {
      return true;
    }
  }
  return false;
}

// Dry run and Start migration are never pressed: the result depends on OG CaTH, and a migration changes shared data
test.describe("Migration > Locations", () => {
  test.beforeEach(async ({ page }) => {
    await authenticateSystemAdmin(page);
  });

  test("system admin can open the Migration > Locations screen @nightly", async ({ page }) => {
    await page
      .getByRole("main")
      .getByRole("link", { name: /^Migration\b/ })
      .click();
    await page.waitForURL("**/migration");
    await page
      .getByRole("main")
      .getByRole("link", { name: /^Locations\b/ })
      .click();
    await page.waitForURL("**/migration-locations");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Locations");
    await expect(page.locator("#location-migration-summary")).toContainText("Locations in AI CaTH");
    await expect(page.getByRole("button", { name: "Dry run" })).toBeVisible();
    await expect(page.getByText("Run history", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/migration");

    const accessibilityScanResults = await axeCheck(page).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);

    await page.goto("/migration-locations?lng=cy");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("[WELSH TRANSLATION REQUIRED: 'Locations']");
    const welshScanResults = await axeCheck(page).analyze();
    expect(welshScanResults.violations).toEqual([]);

    // The locale is kept in the session, so switch back to English before the English-label steps
    await page.goto("/migration-locations?lng=en");

    await page.goto("/migration-locations-confirm?dryRunId=not-a-run");
    await page.waitForURL("**/migration-locations");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Locations");

    const download = await page.goto("/migration-locations-download?runId=not-a-run");
    expect(download?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");

    await page.goto("/migration-locations");
    expect(await tabTo(page, "dry-run")).toBe(true);
    await expect(page.getByRole("button", { name: "Dry run" })).toBeFocused();
  });
});
