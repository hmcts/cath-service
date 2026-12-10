import { expect, type Page, test } from "@playwright/test";
import { axeCheck } from "../../utils/axe-helper.js";
import { generateTestId } from "../../utils/dynamic-test-data.js";
import { loginWithSSO } from "../../utils/sso-helpers.js";
import { prefixName } from "../../utils/test-prefix.js";
import { createTestLocation, deleteTestLocation } from "../../utils/test-support-api.js";

// Far above any real location id, so the "not found" check can never hit a real court
const UNKNOWN_LOCATION_ID = 2_000_000_000;

// GOV.UK Frontend's conditional-reveal radios set aria-expanded on the radio input, which axe 4.13
// flags as aria-allowed-attr. This is third-party markup outside our control.
const CONDITIONAL_RADIOS_DISABLED_RULES = ["aria-allowed-attr"];

const createdLocationIds: number[] = [];

test.describe("User communication management", () => {
  test.afterAll(async () => {
    for (const locationId of createdLocationIds) {
      await deleteTestLocation(locationId).catch(() => undefined);
    }
  });

  test("system admin can add, change and delete a court communication @nightly", async ({ page }) => {
    // A test-owned court and a VENUE communication keep this journey parallel-safe: no other page shows the banner
    const testId = generateTestId();
    const court = await createTestLocation({
      name: prefixName(`Communication Court ${testId}`),
      welshName: prefixName(`Llys Cyfathrebu ${testId}`),
      subJurisdictionIds: []
    });
    createdLocationIds.push(court.locationId);
    const message = prefixName(`Court closed for maintenance ${testId}`);
    const updatedMessage = prefixName(`Court reopens on Monday ${testId}`);
    const welshMessage = `Llys ar gau ${testId}`;

    await page.goto("/system-admin-dashboard");
    await loginWithSSO(page, process.env.SSO_TEST_SYSTEM_ADMIN_EMAIL!, process.env.SSO_TEST_SYSTEM_ADMIN_PASSWORD!);
    await page.waitForURL("/system-admin-dashboard");

    // Dashboard tile leads to the list page
    await page.getByRole("link", { name: "User Communication Management" }).click();
    await page.waitForURL("**/user-communication-management");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("User communication management");
    await expectNoAccessibilityViolations(page);

    // Add: empty submission shows the type and message errors
    await page.getByRole("button", { name: "Add communication" }).click();
    await page.waitForURL("**/user-communication-details");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add a user communication");
    await page.getByRole("button", { name: "Save communication" }).click();
    const errorSummary = page.locator(".govuk-error-summary");
    await expect(errorSummary).toContainText("Select who should see this communication");
    await expect(errorSummary).toContainText("Enter a message in English");

    // A court communication needs at least one location ID
    await page.getByLabel("Users viewing a specific court or tribunal").check();
    await page.getByRole("button", { name: "Save communication" }).click();
    await expect(errorSummary).toContainText("Enter at least one location ID");

    // An unknown location ID is rejected, and the error link moves focus to the field
    await page.getByLabel("Location IDs").fill(String(UNKNOWN_LOCATION_ID));
    await page.getByLabel("Message in English", { exact: true }).fill(message);
    await page.getByRole("button", { name: "Save communication" }).click();
    await expect(errorSummary).toContainText(`No court or tribunal found for location ID ${UNKNOWN_LOCATION_ID}`);
    await expect(page.getByLabel("Message in English", { exact: true })).toHaveValue(message);
    await expectNoAccessibilityViolations(page, CONDITIONAL_RADIOS_DISABLED_RULES);
    await errorSummary.getByRole("link", { name: /No court or tribunal found/ }).click();
    await expect(page.getByLabel("Location IDs")).toBeFocused();

    // Valid submission
    await page.getByLabel("Location IDs").fill(String(court.locationId));
    await page.getByLabel("Message in Welsh (optional)").fill(welshMessage);
    await page.getByRole("button", { name: "Save communication" }).click();
    await page.waitForURL("**/user-communication-success");
    await expect(page.getByRole("heading", { name: "Communication added" })).toBeVisible();

    // The list shows the new row with the court name
    await page.getByRole("link", { name: "Manage user communications" }).click();
    const row = page.getByRole("row").filter({ hasText: message });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(court.name);
    await expect(row).toContainText(welshMessage);

    // Welsh content on the list page
    await page.goto("/user-communication-management?lng=cy");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("User communication management");
    await expect(page.getByRole("columnheader", { name: "Camau gweithredu" })).toBeVisible();
    await page.goto("/user-communication-management?lng=en");

    // The banner shows on the court's summary page
    await page.goto(`/summary-of-publications?locationId=${court.locationId}&lng=en`);
    const banner = page.getByRole("main").getByRole("region", { name: "Important" });
    await expect(banner).toContainText(message);

    // Change, activated from the keyboard
    await page.goto("/user-communication-management");
    const changeLink = page
      .getByRole("row")
      .filter({ hasText: message })
      .getByRole("link", { name: /^Change/ });
    await changeLink.focus();
    await expect(changeLink).toBeFocused();
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/user-communication-details\?id=/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Change user communication");
    await expect(page.getByLabel("Users viewing a specific court or tribunal")).toBeChecked();
    await expect(page.getByLabel("Location IDs")).toHaveValue(String(court.locationId));
    await page.getByLabel("Message in English", { exact: true }).fill(updatedMessage);
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.waitForURL("**/user-communication-success");
    await expect(page.getByRole("heading", { name: "Communication updated" })).toBeVisible();

    await page.goto(`/summary-of-publications?locationId=${court.locationId}&lng=en`);
    await expect(page.getByRole("main").getByRole("region", { name: "Important" })).toContainText(updatedMessage);
    await expect(page.getByText(message)).toHaveCount(0);

    // Delete: no selection is an error, and "No" keeps the row
    await page.goto("/user-communication-management");
    const updatedRow = page.getByRole("row").filter({ hasText: updatedMessage });
    await updatedRow.getByRole("link", { name: /^Delete/ }).click();
    await page.waitForURL(/\/user-communication-delete\?id=/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Are you sure you want to delete this communication?");
    await expect(page.locator(".govuk-summary-list")).toContainText(updatedMessage);
    await expectNoAccessibilityViolations(page);
    const deleteUrl = page.url();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(errorSummary).toContainText("Select yes if you want to delete this communication");
    await page.getByLabel("No").check();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/user-communication-management");
    await expect(page.getByRole("row").filter({ hasText: updatedMessage })).toHaveCount(1);

    // Delete: "Yes" removes the row and the banner
    await page.goto(deleteUrl);
    await page.getByLabel("Yes").check();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/user-communication-success");
    await expect(page.getByRole("heading", { name: "Communication deleted" })).toBeVisible();

    await page.getByRole("link", { name: "Manage user communications" }).click();
    await expect(page.getByRole("row").filter({ hasText: updatedMessage })).toHaveCount(0);

    await page.goto(`/summary-of-publications?locationId=${court.locationId}&lng=en`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(court.name);
    await expect(page.getByText(updatedMessage)).toHaveCount(0);
  });

  test("CTSC admin cannot reach user communication management", async ({ page }) => {
    await page.goto("/admin-dashboard");
    await loginWithSSO(page, process.env.SSO_TEST_CTSC_ADMIN_EMAIL!, process.env.SSO_TEST_CTSC_ADMIN_PASSWORD!);
    await page.waitForURL("/admin-dashboard");
    await expect(page.getByRole("link", { name: "User Communication Management" })).toHaveCount(0);

    await page.goto("/user-communication-management");
    await page.waitForURL("/admin-dashboard");
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("User communication management");
  });
});

async function expectNoAccessibilityViolations(page: Page, disabledRules: string[] = []) {
  const results = await axeCheck(page, disabledRules).analyze();
  expect(results.violations).toEqual([]);
}
