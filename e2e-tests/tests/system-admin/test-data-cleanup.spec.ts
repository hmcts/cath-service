import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { axeCheck } from "../../utils/axe-helper.js";
import { switchLanguage } from "../../utils/language-helpers.js";
import { loginWithSSO } from "../../utils/sso-helpers.js";
import { getTestPrefix } from "../../utils/test-prefix.js";
import {
  checkFlatFileExists,
  createPendingTestDataCleanupRequest,
  createTestArtefact,
  createTestLocation,
  createTestSubscription,
  createTestUser,
  getListTypeByName,
  getTestArtefacts,
  getTestSubscriptions,
  uploadTestFlatFile
} from "../../utils/test-support-api.js";

const LIST_TYPE_NAME = "CIVIL_DAILY_CAUSE_LIST";

// Each journey has its own prefix inside the run prefix, so a clean-up never touches data other specs are using,
// while global teardown still removes anything left behind
function journeyPrefix(journey: string): string {
  return `${getTestPrefix()}TDC${journey}_`;
}

async function signInAsSystemAdmin(page: Page) {
  const email = process.env.SSO_TEST_SYSTEM_ADMIN_EMAIL;
  const password = process.env.SSO_TEST_SYSTEM_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("SSO_TEST_SYSTEM_ADMIN_EMAIL and SSO_TEST_SYSTEM_ADMIN_PASSWORD must be set");
  }

  await page.goto("/system-admin-dashboard");
  if (page.url().includes("login.microsoftonline.com")) {
    await loginWithSSO(page, email, password);
  }
}

// A location holding one flat-file publication, and a user subscribed to that location
async function seedTestData(prefix: string) {
  const location = await createTestLocation({ name: `${prefix}Court`, welshName: `${prefix}Llys` });
  const listType = (await getListTypeByName(LIST_TYPE_NAME)) as { id: number };
  const artefact = await createTestArtefact({
    locationId: location.locationId.toString(),
    listTypeId: listType.id,
    contentDate: new Date().toISOString(),
    isFlatFile: true,
    provenance: "MANUAL_UPLOAD"
  });
  await uploadTestFlatFile({ artefactId: artefact.artefactId, content: Buffer.from("%PDF-1.4 test data clean-up"), extension: ".pdf" });
  const user = await createTestUser({
    email: `${prefix}user@test.hmcts.net`,
    firstName: "Clean",
    surname: "Up",
    userProvenance: "B2C_IDAM",
    userProvenanceId: `${prefix}provenance`,
    role: "VERIFIED"
  });
  await createTestSubscription({ userId: user.userId, searchType: "LOCATION_ID", searchValue: location.locationId.toString() });

  return { locationId: location.locationId.toString(), artefactId: artefact.artefactId, userId: user.userId };
}

async function expectNoAccessibilityViolations(page: Page) {
  const results = await axeCheck(page).analyze();
  expect(results.violations).toEqual([]);
}

test.describe("System Admin test data clean-up", () => {
  test("a System Admin raises a clean-up request, cannot approve it, and withdraws it", async ({ page }) => {
    const prefix = journeyPrefix("1");
    const seeded = await seedTestData(prefix);
    await signInAsSystemAdmin(page);

    // The screen is reached from the Migration area
    await page.goto("/migration");
    await page.getByRole("link", { name: /Test data clean-up/ }).click();
    await expect(page).toHaveURL(/\/test-data-cleanup$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Test data clean-up");
    await expectNoAccessibilityViolations(page);

    // Validation: missing and too-short prefixes
    await page.getByRole("button", { name: "Find test data" }).click();
    await expect(page.locator(".govuk-error-summary")).toContainText("Enter a prefix");
    await page.getByLabel("Prefix").fill("E2E_");
    await page.getByRole("button", { name: "Find test data" }).click();
    await expect(page.locator(".govuk-error-summary")).toContainText("Prefix must be 5 characters or more");
    await expect(page.locator("#prefix-error")).toContainText("Prefix must be 5 characters or more");
    await expectNoAccessibilityViolations(page);

    // Empty state: a valid prefix with no matches has no Delete button
    await page.getByLabel("Prefix").fill(`${prefix}NOTHING_`);
    await page.getByRole("button", { name: "Find test data" }).click();
    await expect(page).toHaveURL(/\/test-data-cleanup-preview/);
    await expect(page.getByRole("heading", { name: "No matching test data" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete test data" })).toHaveCount(0);

    // Preview the seeded data
    await page.getByRole("link", { name: "Change search criteria" }).click();
    await page.getByLabel("Prefix").fill(prefix);
    await page.getByRole("button", { name: "Find test data" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check the matching test data");
    const counts = page.locator("#counts");
    await expect(counts.locator(".govuk-summary-list__row", { hasText: "Publications" })).toContainText("1");
    await expect(counts.locator(".govuk-summary-list__row", { hasText: "Subscriptions" })).toContainText("1");
    await expect(counts.locator(".govuk-summary-list__row", { hasText: "Users" })).toContainText("1");
    await expect(counts.locator(".govuk-summary-list__row", { hasText: "Locations" })).toContainText("1");
    await expect(counts.locator(".govuk-summary-list__row", { hasText: "Total" })).toContainText("4");
    await expect(page.locator("#samples")).toContainText(`${prefix}user@test.hmcts.net`);
    await expect(page.locator("#samples")).toContainText(`${prefix}Court`);

    // Welsh
    await switchLanguage(page, "cy");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("[WELSH TRANSLATION REQUIRED: 'Check the matching test data']");
    await expect(page.locator("#counts")).toContainText("Defnyddwyr");
    await switchLanguage(page, "en");
    await expectNoAccessibilityViolations(page);

    // Warning page: a wrong prefix is refused and raises nothing
    await page.getByRole("button", { name: "Delete test data" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Are you sure you want to delete this test data?");
    await expect(page.locator(".govuk-warning-text")).toContainText("Deleted data cannot be recovered");
    await expectNoAccessibilityViolations(page);
    await page.getByLabel("Enter the prefix to confirm").fill(`${prefix}WRONG`);
    await page.getByRole("button", { name: "Send for approval" }).click();
    await expect(page.locator(".govuk-error-summary")).toContainText("The prefix you entered does not match");

    // Retype the prefix and submit with the keyboard
    const confirmInput = page.getByLabel("Enter the prefix to confirm");
    await confirmInput.fill(prefix);
    await confirmInput.press("Enter");
    await expect(page).toHaveURL(/\/test-data-cleanup-requested\?id=/);
    await expect(page.locator(".govuk-panel")).toContainText("Clean-up request sent for approval");
    await expect(page.locator("#criteria")).toContainText(prefix);
    await expectNoAccessibilityViolations(page);

    // The request is waiting for approval
    await page.getByRole("link", { name: "View clean-up requests" }).click();
    const pendingRow = page.locator("#pending-requests tbody tr", { hasText: prefix });
    await expect(pendingRow).toHaveCount(1);
    await expect(pendingRow).toContainText("4");
    await expectNoAccessibilityViolations(page);

    // The requester cannot approve their own request
    await pendingRow.getByRole("link", { name: /View/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Test data clean-up request");
    await expect(page.locator("#status")).toHaveText("Pending approval");
    await expect(page.getByRole("button", { name: "Approve and run clean-up" })).toHaveCount(0);
    await expect(page.locator("#own-request")).toContainText("You raised this request. Another System Admin must approve it.");
    await expectNoAccessibilityViolations(page);

    // A crafted approval POST is refused too
    const requestUrl = page.url();
    const crafted = await page.request.post(`${new URL(requestUrl).pathname}/approve`, { maxRedirects: 0 });
    expect(crafted.status()).toBe(302);
    await page.goto(requestUrl);
    await expect(page.locator(".govuk-error-summary")).toContainText("You cannot approve a request you raised");

    // Withdraw it
    await page.getByRole("button", { name: "Withdraw request" }).click();
    await expect(page).toHaveURL(/\/test-data-cleanup-requests$/);
    await expect(page.locator(".govuk-notification-banner--success")).toContainText("Clean-up request withdrawn. Nothing was deleted.");
    const historyRow = page.locator("#history tbody tr", { hasText: prefix });
    await expect(historyRow.locator(".govuk-tag")).toHaveText("Rejected");
    await expect(page.locator("#pending-requests tbody tr", { hasText: prefix })).toHaveCount(0);

    // Nothing was deleted
    expect(await getTestArtefacts({ locationId: seeded.locationId })).toHaveLength(1);
    expect(await getTestSubscriptions({ userId: seeded.userId })).toHaveLength(1);
    expect((await checkFlatFileExists(seeded.artefactId, ".pdf", "artefact")).exists).toBe(true);

    // The request and the withdrawal are audited
    await page.goto(`/audit-log-list?actions=${encodeURIComponent("Test data clean-up request")}&actions=${encodeURIComponent("Test data clean-up reject")}`);
    await expect(page.locator("table")).toContainText("Test data clean-up request");
    await expect(page.locator("table")).toContainText("Test data clean-up reject");
  });

  test("another System Admin approves a request and the clean-up runs", async ({ page }) => {
    const prefix = journeyPrefix("2");
    const seeded = await seedTestData(prefix);
    const { id } = await createPendingTestDataCleanupRequest(prefix, `${prefix}requester@test.hmcts.net`);
    await signInAsSystemAdmin(page);

    // The approver sees the criteria and the counts when requested and now
    await page.goto(`/test-data-cleanup-request/${id}`);
    await expect(page.locator("#criteria")).toContainText(prefix);
    await expect(page.locator("#details")).toContainText(`${prefix}requester@test.hmcts.net`);
    const totalRow = page.locator("#counts tbody tr", { hasText: "Total" });
    await expect(totalRow.locator("td").nth(0)).toHaveText("4");
    await expect(totalRow.locator("td").nth(1)).toHaveText("4");
    await expectNoAccessibilityViolations(page);

    // Welsh
    await switchLanguage(page, "cy");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("[WELSH TRANSLATION REQUIRED: 'Test data clean-up request']");
    await switchLanguage(page, "en");

    // Approve and run
    await page.getByRole("button", { name: "Approve and run clean-up" }).click();
    await expect(page).toHaveURL(new RegExp(`/test-data-cleanup-complete/${id}$`));
    await expect(page.locator(".govuk-panel")).toContainText("Test data clean-up complete");
    await expect(page.locator(".govuk-panel")).toContainText("4 records deleted");
    await expect(page.locator("#deleted .govuk-summary-list__row", { hasText: "Publications" })).toContainText("1");
    await expect(page.locator("#deleted .govuk-summary-list__row", { hasText: "Users" })).toContainText("1");
    await expect(page.locator("#files .govuk-summary-list__row", { hasText: "Uploaded publication files" })).toContainText("1");
    await expectNoAccessibilityViolations(page);

    // The records and the flat file are gone
    expect(await getTestArtefacts({ locationId: seeded.locationId })).toHaveLength(0);
    expect(await getTestSubscriptions({ userId: seeded.userId })).toHaveLength(0);
    expect((await checkFlatFileExists(seeded.artefactId, ".pdf", "artefact")).exists).toBe(false);

    // History shows the completed request with the approver and the deleted counts
    await page.getByRole("link", { name: "View all clean-up requests" }).click();
    const historyRow = page.locator("#history tbody tr", { hasText: prefix });
    await expect(historyRow.locator(".govuk-tag")).toHaveText("Completed");
    await expect(historyRow).toContainText(process.env.SSO_TEST_SYSTEM_ADMIN_EMAIL!, { ignoreCase: true });
    await expect(historyRow).toContainText("4");
    await expectNoAccessibilityViolations(page);

    // The approval and the run are audited
    await page.goto(`/audit-log-list?actions=${encodeURIComponent("Test data clean-up approve")}&actions=${encodeURIComponent("Test data clean-up run")}`);
    await expect(page.locator("table")).toContainText("Test data clean-up approve");
    await expect(page.locator("table")).toContainText("Test data clean-up run");

    // Approving the same request again is refused
    const resubmitted = await page.request.post(`/test-data-cleanup-request/${id}/approve`, { maxRedirects: 0 });
    expect(resubmitted.status()).toBe(302);
    await page.goto(`/test-data-cleanup-request/${id}`);
    await expect(page.locator(".govuk-error-summary")).toContainText("This request has already been approved or rejected");
    await expect(page.locator("#status")).toHaveText("Completed");
  });
});
