import fs from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import ExcelJSPkg from "exceljs";
import { axeCheck } from "../../utils/axe-helper.js";
import { loginWithSSO } from "../../utils/sso-helpers.js";
import { getTestRunStartedAt } from "../../utils/test-prefix.js";
import { deleteMigrationTestData } from "../../utils/test-support-api.js";

// Needs the web app started with MIGRATION_USER_SOURCE=fixture (playwright.config.ts, and preview's helm values).
// The fixture (libs/migration/src/users/fixture-source.ts) has 8 users with 12 subscriptions: 6 users map, a third
// party is skipped and a super admin fails; subscriptions include a missing location, a LIST_TYPE and an API_COURTEL.
const { Workbook } = ExcelJSPkg;
const FIXTURE_USER_ID = "e2e00000-0000-4000-8000-000000000001";
const SHARED_EMAIL = "e2e-migration-shared@test.hmcts.net";
const RUN_TIMEOUT_MS = 60_000;

// The journeys share the global migration lock, so they cannot run in parallel. Each signs in with SSO and waits
// for several background runs, so they need longer than the 60 second default.
test.describe.configure({ mode: "serial", timeout: 5 * 60_000 });

test.describe("Migration > Users (including subscriptions)", () => {
  const adminEmail = () => process.env.SSO_TEST_SYSTEM_ADMIN_EMAIL!;

  test.beforeAll(async () => {
    await deleteMigrationTestData(adminEmail(), getTestRunStartedAt());
  });

  test.afterAll(async () => {
    await deleteMigrationTestData(adminEmail(), getTestRunStartedAt());
  });

  test.beforeEach(async ({ page }) => {
    await page.goto("/system-admin-dashboard");
    await loginWithSSO(page, adminEmail(), process.env.SSO_TEST_SYSTEM_ADMIN_PASSWORD!);
    await page.waitForURL("**/system-admin-dashboard");
  });

  test("system admin dry runs, migrates all users and re-runs without duplicates @nightly", async ({ page }) => {
    // Reach the page through the tiles
    await page.locator('a.admin-tile[href="/migration"]').click();
    await page.waitForURL("**/migration");
    await page.locator('a.admin-tile[href="/migration-users"]').click();
    await page.waitForURL("**/migration-users");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Users (including subscriptions)");

    // Validation: no option chosen
    await page.getByRole("button", { name: "Dry run" }).click();
    await expect(page.locator(".govuk-error-summary")).toContainText("Select which users you want to migrate");
    await page.locator(".govuk-error-summary").getByRole("link", { name: "Select which users you want to migrate" }).click();
    await expect(page.locator("#scope")).toBeFocused();

    // Validation: From after To
    await page.getByLabel("Users who last signed in between dates").check();
    await fillDate(page, "lastSignedInFrom", ["2", "3", "2026"]);
    await fillDate(page, "lastSignedInTo", ["1", "3", "2026"]);
    await page.getByRole("button", { name: "Dry run" }).click();
    await expect(page.locator(".govuk-error-summary")).toContainText(
      "The date users last signed in from must be the same as or before the date users last signed in to"
    );
    await expect(page.locator("#lastSignedInFrom-day")).toHaveValue("2");
    await expectNoAccessibilityViolations(page);

    // Welsh
    await page.goto("/migration-users?lng=cy");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Users (including subscriptions)");
    await expect(page.getByRole("heading", { level: 2, name: "Crynodeb" })).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await page.goto("/migration-users?lng=en");

    // Dry run of all users: counts, the missing-location failure and the CSV, with nothing written
    const aiUsersBefore = await summaryValue(page, "Users in AI CaTH");
    await page.getByLabel("All users").check();
    await page.getByRole("button", { name: "Dry run" }).click();
    await page.waitForURL(/\/migration-users-run\/[0-9a-f-]{36}$/);
    await waitForRunToFinish(page);
    await expect(page.locator("#run-status")).toContainText("Dry run");
    await expect(page.locator("#run-status")).toContainText("Completed with errors");
    await expectTallies(page, { user: ["8", "6", "1", "1"], subscription: ["12", "7", "3", "2"] });
    // The third party (and its one subscription), the CFT user's API_COURTEL subscription, and the super admin's subscription
    await expectSkipReasons(page, [
      ["Third-party account (not migrated, managed separately)", "1", "1"],
      ["Non-email channel (API_COURTEL)", "0", "1"],
      ["User was not migrated", "0", "1"]
    ]);
    // One accordion section per failure reason, in the fixed reason order, each with the fixture's one failure
    const failures = page.locator("#run-failures");
    await expect(failures.locator(".govuk-accordion__section-heading-text")).toHaveText([
      "Role has no equivalent in AI CaTH",
      "Location does not exist in AI CaTH",
      "Subscription type has no equivalent in AI CaTH",
      "List type does not exist in AI CaTH"
    ]);
    await expect(failures.locator(".govuk-accordion__section-summary")).toHaveText(["1 record", "1 record", "1 record", "1 record"]);
    await expect(failures).not.toContainText("@test.hmcts.net");
    await expect(page.locator("#failures-location-not-found-table")).toBeHidden();
    await failures.getByRole("button", { name: /Location does not exist in AI CaTH/ }).click();
    // No Reason column inside a section, and no Detail column, because a missing location has no detail
    const locationTable = page.locator("#failures-location-not-found-table");
    await expect(locationTable).toBeVisible();
    await expect(locationTable.locator("thead th")).toHaveText(["OG CaTH user ID", "Record type", "Search type", "Search value"]);
    await expect(locationTable.locator("tbody tr")).toHaveCount(1);
    await expect(locationTable.locator("tbody tr td")).toHaveText(["e2e00000-0000-4000-8000-000000000002", "Subscription", "LOCATION_ID", "999999999"]);
    await expectNoAccessibilityViolations(page);

    const sectionDownloadPromise = page.waitForEvent("download");
    // The reason is visually hidden link text, which Playwright joins with a space
    await page.getByRole("link", { name: /^Download these failures as CSV\s*: Location does not exist in AI CaTH$/ }).click();
    const sectionDownload = await sectionDownloadPromise;
    expect(sectionDownload.suggestedFilename()).toMatch(/^migration-users-[0-9a-f-]{36}-location_not_found\.csv$/);
    const sectionCsv = (await fs.readFile(await sectionDownload.path(), "utf8")).split(/\r?\n/).filter(Boolean);
    expect(sectionCsv).toEqual([
      "OG CaTH user ID,Record type,Search type,Search value,Reason,Detail",
      "e2e00000-0000-4000-8000-000000000002,Subscription,LOCATION_ID,999999999,Location does not exist in AI CaTH,"
    ]);

    // The users Excel lists every fixture user with what the dry run would do, and holds no email
    const usersDownloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download users (Excel)" }).click();
    const usersDownload = await usersDownloadPromise;
    expect(usersDownload.suggestedFilename()).toMatch(/^migration-users-[0-9a-f-]{36}\.xlsx$/);
    const usersWorkbook = new Workbook();
    await usersWorkbook.xlsx.readFile(await usersDownload.path());
    const usersSheet = usersWorkbook.getWorksheet("Users");
    expect(usersSheet?.rowCount).toBe(9);
    const statuses = (usersSheet?.getColumn(1).values ?? []).slice(2);
    expect(statuses.filter((status) => status === "New user")).toHaveLength(6);
    expect(statuses).toEqual(expect.arrayContaining(["Skipped", "Failed"]));
    expect(JSON.stringify(usersSheet?.getSheetValues())).not.toContain("@test.hmcts.net");

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download all failures as CSV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^migration-users-[0-9a-f-]{36}\.csv$/);
    const csv = await fs.readFile(await download.path(), "utf8");
    expect(csv.split(/\r?\n/)[0]).toBe("OG CaTH user ID,Record type,Search type,Search value,Reason,Detail");
    expect(csv).toContain("LOCATION_ID,999999999,Location does not exist in AI CaTH");
    expect(csv).toContain("role INTERNAL_SUPER_ADMIN_CTSC");
    expect(csv).not.toContain("@test.hmcts.net");

    // A link to a reason opens that section on load; the super admin's failure has a detail, so its section shows the column
    const dryRunUrl = page.url().split(/[?#]/)[0];
    await page.goto(`${dryRunUrl}?reason=UNMAPPED_ROLE&page=1#failures-unmapped-role`);
    const roleTable = page.locator("#failures-unmapped-role-table");
    await expect(roleTable).toBeVisible();
    await expect(page.locator("#failures-location-not-found-table")).toBeHidden();
    await expect(roleTable.locator("thead th")).toHaveText(["OG CaTH user ID", "Record type", "Search type", "Search value", "Detail"]);
    await expect(roleTable.locator("tbody tr td")).toHaveText(["e2e00000-0000-4000-8000-000000000005", "User", "", "", "role INTERNAL_SUPER_ADMIN_CTSC"]);

    await page.goto("/migration-users");
    expect(await summaryValue(page, "Users in AI CaTH")).toBe(aiUsersBefore);
    await expect(page.locator("#run-history")).toContainText("Dry run");

    // New data available shows what the all-users dry run would migrate
    const newData = await summaryValue(page, "New data available");
    expect(newData).toContain("6 users and 7 subscriptions would be migrated, from the dry run of all users at");
    expect(newData).toContain(`by ${adminEmail()}`);

    // Migrate the dry run's users from its run page, through the confirmation page
    await page.goto(dryRunUrl);
    await page.getByRole("button", { name: "Start migration" }).click();
    await page.waitForURL(/\/migration-users-confirm$/);
    await expect(page.locator("#selection")).toContainText("All users");
    await expect(page.locator("#selection")).toContainText("8");
    await expect(page.locator("#selection")).toContainText("12");
    await expectNoAccessibilityViolations(page);
    await page.getByRole("button", { name: "Confirm and start migration" }).click();
    await page.waitForURL(/\/migration-users-run\/[0-9a-f-]{36}$/);
    await waitForRunToFinish(page);
    await expect(page.locator("#run-status")).toContainText("Completed with errors");
    await expectTallies(page, { user: ["8", "6", "1", "1"], subscription: ["12", "7", "3", "2"] });

    // The migration has made the dry run's figure out of date
    await page.goto("/migration-users");
    expect(await summaryValue(page, "New data available")).toBe("Run a dry run of all users to see what would be migrated");

    // Running it again creates no duplicates: every user and subscription already there is skipped
    await startMigration(page, async () => {
      await page.getByLabel("All users").check();
    });
    await page.getByRole("button", { name: "Confirm and start migration" }).click();
    await page.waitForURL(/\/migration-users-run\/[0-9a-f-]{36}$/);
    await waitForRunToFinish(page);
    await expectTallies(page, { user: ["8", "0", "7", "1"], subscription: ["12", "0", "10", "2"] });
    await expectSkipReasons(page, [
      ["Third-party account (not migrated, managed separately)", "1", "1"],
      ["Already in AI CaTH", "6", "7"],
      ["Non-email channel (API_COURTEL)", "0", "1"],
      ["User was not migrated", "0", "1"]
    ]);

    // Run history and the audit log record the runs
    await page.goto("/migration-users");
    const historyRows = page.locator("#run-history tbody tr");
    await expect(historyRows.nth(0)).toContainText("Migration");
    await expect(historyRows.nth(1)).toContainText("Migration");
    // Columns: started, type, users selected, status, users, subscriptions, details
    await expect(historyRows.nth(2).locator("td").nth(1).locator(".govuk-tag--grey")).toHaveText("Dry run");
    await expect(historyRows.nth(0).locator("td").nth(4).locator("li")).toHaveCount(3);
    await page.goto(`/audit-log-list?email=${encodeURIComponent(adminEmail())}`);
    await expect(page.locator("table.govuk-table")).toContainText("Migrate Users Run Finished");
    await expect(page.locator("table.govuk-table")).toContainText("Migrate Users Dry Run");
    await expect(page.locator("table.govuk-table").getByText("Migrate Users", { exact: true }).first()).toBeVisible();
  });

  test("system admin migrates an individual user @nightly", async ({ page, browser }) => {
    // Journey A has already migrated every fixture user, so without this the run below would only skip them
    await deleteMigrationTestData(adminEmail(), getTestRunStartedAt());
    await page.goto("/migration-users");

    // Not in OG CaTH
    await startMigration(page, async () => {
      await page.getByLabel("Individual user").check();
      await page.getByLabel("Email address or OG CaTH user ID").fill("nobody@test.hmcts.net");
    });
    await page.waitForURL("**/migration-users");
    await expect(page.locator(".govuk-error-summary")).toContainText("No user found in OG CaTH with that email address or user ID");
    await expect(page.getByLabel("Email address or OG CaTH user ID")).toHaveValue("nobody@test.hmcts.net");

    // An email more than one OG CaTH user has
    await startMigration(page, async () => {
      await page.getByLabel("Email address or OG CaTH user ID").fill(SHARED_EMAIL);
    });
    await expect(page.locator(".govuk-error-summary")).toContainText("More than one user has this email address. Search by user ID instead.");

    // Found by user ID: preview the user and their subscriptions
    await startMigration(page, async () => {
      await page.getByLabel("Email address or OG CaTH user ID").fill(FIXTURE_USER_ID);
    });
    await page.waitForURL("**/migration-users-confirm");
    await expect(page.locator("#og-user")).toContainText("e2e-migration-verified@test.hmcts.net");
    await expect(page.locator("#og-subscriptions")).toContainText("E2E-MIG-001");
    await expect(page.locator("#og-subscriptions tbody tr")).toHaveCount(2);
    await expectNoAccessibilityViolations(page);

    // Welsh on the confirmation page
    await page.goto("/migration-users-confirm?lng=cy");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Check before you start the migration");
    await expect(page.getByRole("button", { name: "Canslo" })).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await page.goto("/migration-users-confirm?lng=en");

    await page.getByRole("button", { name: "Confirm and start migration" }).click();
    await page.waitForURL(/\/migration-users-run\/[0-9a-f-]{36}$/);
    await waitForRunToFinish(page);
    await expect(page.locator("#run-status .govuk-tag--green")).toHaveText("Completed");
    await expect(page.locator("#run-details")).toContainText(`Individual user: ${FIXTURE_USER_ID}`);
    // Cells after the record type: in OG CaTH, migrated, skipped, failed
    const userTally = page.locator("#run-tallies tbody tr").nth(0).locator("td");
    await expect(userTally).toHaveText(["1", "1", "0", "0"]);
    const subscriptionTally = page.locator("#run-tallies tbody tr").nth(1).locator("td");
    await expect(subscriptionTally).toHaveText(["2", "2", "0", "0"]);

    // Other roles cannot use the page
    const internalAdminContext = await browser.newContext();
    const internalAdminPage = await internalAdminContext.newPage();
    try {
      await internalAdminPage.goto("/admin-dashboard");
      await loginWithSSO(internalAdminPage, process.env.SSO_TEST_LOCAL_ADMIN_EMAIL!, process.env.SSO_TEST_LOCAL_ADMIN_PASSWORD!);
      await internalAdminPage.waitForURL("**/admin-dashboard");
      await internalAdminPage.goto("/migration-users");
      await internalAdminPage.waitForURL("**/admin-dashboard");
      await expect(internalAdminPage.getByRole("heading", { level: 1 })).not.toHaveText("Users (including subscriptions)");
    } finally {
      await internalAdminContext.close();
    }
  });
});

async function startMigration(page: Page, chooseOptions: () => Promise<void>) {
  await chooseOptions();
  await page.getByRole("button", { name: "Start migration" }).click();
}

async function fillDate(page: Page, field: string, [day, month, year]: [string, string, string]) {
  await page.locator(`#${field}-day`).fill(day);
  await page.locator(`#${field}-month`).fill(month);
  await page.locator(`#${field}-year`).fill(year);
}

// The run page has no meta refresh (WCAG 2.2.1), so poll by following its Refresh link
async function waitForRunToFinish(page: Page) {
  await expect(async () => {
    const refresh = page.locator("#refresh-link");
    if (await refresh.isVisible()) {
      await refresh.click();
    }
    await expect(page.locator("#run-status")).not.toContainText("In progress", { timeout: 1_000 });
  }).toPass({ timeout: RUN_TIMEOUT_MS });
}

async function expectTallies(page: Page, expected: { user: string[]; subscription: string[] }) {
  const rows = page.locator("#run-tallies tbody tr");
  await expect(rows.nth(0).locator("td")).toHaveText(expected.user);
  await expect(rows.nth(1).locator("td")).toHaveText(expected.subscription);
}

async function expectSkipReasons(page: Page, expected: [reason: string, users: string, subscriptions: string][]) {
  const table = page.getByRole("table", { name: "Why records were skipped" });
  await expect(table.locator("tbody tr th")).toHaveText(expected.map(([reason]) => reason));
  await expect(table.locator("tbody tr td")).toHaveText(expected.flatMap(([, users, subscriptions]) => [users, subscriptions]));
}

async function summaryValue(page: Page, key: string): Promise<string> {
  const row = page.locator("#migration-summary .govuk-summary-list__row").filter({ has: page.locator(".govuk-summary-list__key", { hasText: key }) });
  return (await row.locator(".govuk-summary-list__value").innerText()).trim();
}

// GOV.UK Frontend's Radios script sets aria-expanded on a radio that controls a conditional reveal
// (govuk-frontend/dist/govuk/components/radios/radios.mjs), which axe reports as aria-allowed-attr. Only that
// known third-party case is ignored; any other aria-allowed-attr node still fails.
const CONDITIONAL_RADIO = /^<input class="govuk-radios__input"[^>]*aria-controls="conditional-[^"]+"[^>]*aria-expanded="(true|false)"/;

async function expectNoAccessibilityViolations(page: Page) {
  const results = await axeCheck(page).analyze();
  const violations = results.violations.filter(
    (violation) => !(violation.id === "aria-allowed-attr" && violation.nodes.every((node) => CONDITIONAL_RADIO.test(node.html)))
  );
  expect(violations).toEqual([]);
}
