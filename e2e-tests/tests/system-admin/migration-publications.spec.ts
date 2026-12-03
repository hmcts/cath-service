import fs from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { axeCheck } from "../../utils/axe-helper.js";
import { loginWithSSO } from "../../utils/sso-helpers.js";
import { getTestRunStartedAt } from "../../utils/test-prefix.js";
import { deletePublicationMigrationTestData } from "../../utils/test-support-api.js";

// Needs the web app started with MIGRATION_PUBLICATION_SOURCE=fixture (playwright.config.ts, and preview's helm
// values). The fixture (libs/migration/src/publications/fixture-source.ts) has 19 artefacts over three days: 8 map
// and copy (a JSON list, two flat files, a bilingual list, one whose PDF OG CaTH does not have, a general publication,
// an interim applications list and a payload changed so AI CaTH's schema accepts it), one is expired, 2 are left out on purpose
// (a NoMatch court and OG CaTH's test court) and 8 fail (mapping, an invalid payload, a missing payload, a size
// mismatch and a checksum failure).
const FIXTURE_PREFIX = "e2e1484a-0000-4000-8000-0000000000";
const JSON_LIST_ID = `${FIXTURE_PREFIX}01`;
const FLAT_FILE_ID = `${FIXTURE_PREFIX}02`;
const EXPIRED_ID = `${FIXTURE_PREFIX}05`;
const NO_MATCH_ID = `${FIXTURE_PREFIX}06`;
const PDF_NOT_IN_OG_ID = `${FIXTURE_PREFIX}13`;
const TEST_COURT_ID = `${FIXTURE_PREFIX}16`;
const TRANSFORMED_ID = `${FIXTURE_PREFIX}19`;
const UNKNOWN_ID = "1b2c3d4e-0000-4000-8000-000000000099";
const RUN_ID_URL = /\/migration-publications-run\/[0-9a-f-]{36}$/;
const RUN_TIMEOUT_MS = 60_000;

// The journeys share the global migration lock with each other and the users spec, so the "migration-publications"
// Playwright project runs them one at a time, after the chromium project (which runs the users spec) has finished.
// Tagged @nightly like migration-users.spec.ts, so both migration specs run on the same pipeline. Each signs in with
// SSO and waits for several background runs.
test.describe.configure({ mode: "serial", timeout: 5 * 60_000 });

test.describe("Migration > Publications", () => {
  const adminEmail = () => process.env.SSO_TEST_SYSTEM_ADMIN_EMAIL!;

  test.beforeAll(async () => {
    await deletePublicationMigrationTestData(adminEmail(), getTestRunStartedAt());
  });

  test.afterAll(async () => {
    await deletePublicationMigrationTestData(adminEmail(), getTestRunStartedAt());
  });

  test.beforeEach(async ({ page }) => {
    await page.goto("/system-admin-dashboard");
    await loginWithSSO(page, adminEmail(), process.env.SSO_TEST_SYSTEM_ADMIN_PASSWORD!);
    await page.waitForURL("**/system-admin-dashboard");
  });

  test("system admin dry runs and migrates publications without duplicates @nightly", async ({ page }) => {
    // Reach the page through the tiles
    await page.locator('a.admin-tile[href="/migration"]').click();
    await page.waitForURL("**/migration");
    await page.locator('a.admin-tile[href="/migration-publications"]').click();
    await page.waitForURL("**/migration-publications");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Publications");

    // Validation: no option chosen, linked from the error summary
    await page.getByRole("button", { name: "Dry run" }).click();
    const errorSummary = page.locator(".govuk-error-summary");
    await expect(errorSummary).toContainText("Select which publications you want to migrate");
    await errorSummary.getByRole("link", { name: "Select which publications you want to migrate" }).click();
    await expect(page.locator("#scope")).toBeFocused();

    // Validation: From after To, keeping the answers
    await page.getByLabel("Publications between dates").check();
    await fillDate(page, "dateFrom", ["2", "3", "2026"]);
    await fillDate(page, "dateTo", ["1", "3", "2026"]);
    await page.getByLabel("PDDA").check();
    await page.getByRole("button", { name: "Dry run" }).click();
    await expect(errorSummary).toContainText("The from date must be the same as or before the to date");
    await expect(page.locator("#dateFrom-day")).toHaveValue("2");
    await expect(page.getByLabel("PDDA")).toBeChecked();
    await expectNoAccessibilityViolations(page);

    // Welsh
    await page.goto("/migration-publications?lng=cy");
    await expect(page.getByRole("heading", { level: 2, name: "Crynodeb" })).toBeVisible();
    await expect(page.locator("#check-new-data-button")).toContainText("Check for new data");
    await expectNoAccessibilityViolations(page);
    await page.goto("/migration-publications?lng=en");

    // Check for new data counts what is not yet in AI CaTH without starting a run
    const historyRowsBefore = await page.locator("#run-history tbody tr").count();
    await page.getByLabel("All publications").check();
    await page.getByRole("button", { name: "Check for new data" }).click();
    await page.waitForURL("**/migration-publications");
    expect(await summaryValue(page, "New data available")).toContain("12 not yet in AI CaTH and 0 newer in OG CaTH");
    await expect(page.locator("#run-history tbody tr")).toHaveCount(historyRowsBefore);

    // Dry run of all publications: counts, the failure, not migrated and changed sections and their CSVs, with nothing written
    const aiArtefactsBefore = await countCell(page, "Artefacts", "AI CaTH");
    await page.getByLabel("All publications").check();
    await page.getByRole("button", { name: "Dry run" }).click();
    await page.waitForURL(RUN_ID_URL);
    await waitForRunToFinish(page);
    await expect(page.locator("#run-status")).toContainText("Dry run");
    await expect(page.locator("#run-status")).toContainText("Completed with errors");
    await expectTallies(page, { artefact: ["18", "8", "2", "8"], file: ["23", "11", "12", "0"] });
    await expectSkipReasons(page, [
      ["Test court in OG CaTH", "1", "0"],
      ["OG CaTH could not match the publication to a court", "1", "0"],
      ["Welsh PDF (_cy.pdf) not migrated: AI CaTH has nowhere to keep a second PDF for a publication", "0", "1"],
      ["OG CaTH has no copy of this file; AI CaTH can generate it", "0", "1"],
      ["Publication was not migrated", "0", "10"]
    ]);
    const failures = page.locator("#run-failures");
    await expect(failures.locator(".govuk-accordion__section-heading-text")).toHaveText([
      "List type does not exist in AI CaTH",
      "Location does not exist in AI CaTH",
      "Publication type has no equivalent in AI CaTH",
      "Sensitivity has no equivalent in AI CaTH",
      "Payload is not valid for its list type",
      "File is missing in OG CaTH",
      "File size does not match OG CaTH",
      "File failed its checksum"
    ]);
    await expect(failures).not.toContainText("E2E Migration v Fixture");
    for (const notFailed of [NO_MATCH_ID, PDF_NOT_IN_OG_ID, TEST_COURT_ID, TRANSFORMED_ID]) {
      await expect(failures).not.toContainText(notFailed);
    }
    await failures.getByRole("button", { name: /File is missing in OG CaTH/ }).click();
    const missingTable = page.locator("#failures-file-missing-table");
    await expect(missingTable.locator("thead th")).toHaveText(["OG CaTH artefact ID", "Record type", "File name", "Detail"]);
    await expect(missingTable.locator("tbody tr")).toHaveCount(1);
    await expect(missingTable).toContainText(`${FIXTURE_PREFIX}12`);

    // Left out on purpose, so not migrated rather than failed
    await expect(page.locator("#not-migrated-heading")).toHaveText("Not migrated");
    await expect(page.locator("#not-migrated-count")).toHaveText("2 publications not migrated");
    const notMigrated = page.locator("#run-not-migrated");
    await expect(notMigrated.locator(".govuk-accordion__section-heading-text")).toHaveText([
      "Test court in OG CaTH",
      "OG CaTH could not match the publication to a court"
    ]);
    await notMigrated.getByRole("button", { name: /OG CaTH could not match the publication to a court/ }).click();
    const noMatchTable = page.locator("#not-migrated-no-match-location-table");
    await expect(noMatchTable.locator("thead th")).toHaveText(["OG CaTH artefact ID", "Detail"]);
    await expect(noMatchTable.locator("tbody tr td")).toHaveText([NO_MATCH_ID, "location NoMatch999"]);
    await notMigrated.getByRole("button", { name: /Test court in OG CaTH/ }).click();
    await expect(page.locator("#not-migrated-test-location-table tbody tr td")).toHaveText([TEST_COURT_ID, "location 999"]);

    // Changed so AI CaTH's schema accepts it, and still migrated
    await expect(page.locator("#transformed-heading")).toHaveText("Changed during migration");
    await expect(page.locator("#transformed-count")).toHaveText("1 change");
    const transformed = page.locator("#run-transformed");
    await expect(transformed.locator(".govuk-accordion__section-heading-text")).toHaveText(["Missing session channel added (empty)"]);
    await transformed.getByRole("button", { name: /Missing session channel added \(empty\)/ }).click();
    await expect(page.locator("#transformed-iac-session-channel-table tbody tr td")).toHaveText([TRANSFORMED_ID]);
    await expectNoAccessibilityViolations(page);

    const notMigratedDownloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download all publications not migrated as CSV" }).click();
    const notMigratedDownload = await notMigratedDownloadPromise;
    expect(notMigratedDownload.suggestedFilename()).toMatch(/^migration-publications-[0-9a-f-]{36}-not_migrated\.csv$/);
    const notMigratedCsv = (await fs.readFile(await notMigratedDownload.path(), "utf8")).split(/\r?\n/).filter(Boolean);
    expect(notMigratedCsv[0]).toBe("OG CaTH artefact ID,Reason,Detail");
    expect(notMigratedCsv.slice(1).sort()).toEqual([
      `${NO_MATCH_ID},OG CaTH could not match the publication to a court,location NoMatch999`,
      `${TEST_COURT_ID},Test court in OG CaTH,location 999`
    ]);

    const changeDownloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download these changes as CSV: Missing session channel added (empty)" }).click();
    const changeDownload = await changeDownloadPromise;
    expect(changeDownload.suggestedFilename()).toMatch(/^migration-publications-[0-9a-f-]{36}-transformed-iac_session_channel\.csv$/);
    expect((await fs.readFile(await changeDownload.path(), "utf8")).split(/\r?\n/).filter(Boolean)).toEqual([
      "OG CaTH artefact ID,Change,Detail",
      `${TRANSFORMED_ID},Missing session channel added (empty),`
    ]);

    // Welsh on the run page, keeping the language on the CSV links
    const runUrl = page.url();
    await page.goto(`${runUrl}?lng=cy`);
    await expect(page.locator("#not-migrated-heading")).toContainText("WELSH TRANSLATION REQUIRED");
    await expect(page.locator("#download-transformed-csv")).toHaveAttribute("href", /\/notes\?kind=TRANSFORMED&lng=cy$/);
    await expectNoAccessibilityViolations(page);
    await page.goto(`${runUrl}?lng=en`);

    const sectionDownloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download these failures as CSV: Location does not exist in AI CaTH" }).click();
    const sectionDownload = await sectionDownloadPromise;
    expect(sectionDownload.suggestedFilename()).toMatch(/^migration-publications-[0-9a-f-]{36}-location_not_found\.csv$/);
    const sectionCsv = (await fs.readFile(await sectionDownload.path(), "utf8")).split(/\r?\n/).filter(Boolean);
    expect(sectionCsv[0]).toBe("OG CaTH artefact ID,Record type,File name,Reason,Detail");
    expect(sectionCsv.slice(1)).toEqual([`${FIXTURE_PREFIX}07,Artefact,,Location does not exist in AI CaTH,location 999999999`]);

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download all failures as CSV" }).click();
    const csv = await fs.readFile(await (await downloadPromise).path(), "utf8");
    expect(csv.split(/\r?\n/).filter(Boolean)).toHaveLength(9);
    expect(csv).toContain("sensitivity INTERNAL");
    expect(csv).not.toContain("E2E Migration v Fixture");

    await page.goto("/migration-publications");
    expect(await countCell(page, "Artefacts", "AI CaTH")).toBe(aiArtefactsBefore);
    expect(await countCell(page, "Artefacts", "OG CaTH")).toBe("19");
    await expect(page.locator("#run-history tbody tr").first().locator(".govuk-tag--grey")).toHaveText("Dry run");

    // Migrate one source system through the confirmation page
    await page.getByLabel("All publications").check();
    await page.getByLabel("Manual upload").check();
    await page.getByRole("button", { name: "Start migration" }).click();
    await page.waitForURL("**/migration-publications-confirm");
    await expect(page.locator("#selection")).toContainText("All publications; source systems: Manual upload");
    await expect(selectionValue(page, "Artefacts in OG CaTH")).toHaveText("7");
    await expectNoAccessibilityViolations(page);
    await page.getByRole("button", { name: "Confirm and start migration" }).click();
    await page.waitForURL(RUN_ID_URL);
    await waitForRunToFinish(page);
    await expect(page.locator("#run-status .govuk-tag--orange")).toHaveText("Completed with errors");
    await expectTallies(page, { artefact: ["7", "5", "1", "1"], file: ["9", "7", "2", "0"] });

    // Migrate all publications: the five already migrated, and the two left out on purpose, are skipped
    await startAllMigration(page);
    await expectTallies(page, { artefact: ["18", "3", "7", "8"], file: ["23", "4", "19", "0"] });

    // The migrated JSON list and flat file are served from AI CaTH's public pages
    await page.goto(`/civil-and-family-daily-cause-list?artefactId=${JSON_LIST_ID}`);
    await expect(page.getByText("E2E Migration v Fixture").first()).toBeVisible();
    const flatFile = await page.request.get(`/api/flat-file/${FLAT_FILE_ID}/download`);
    expect(flatFile.status()).toBe(200);
    expect((await flatFile.body()).toString()).toContain("E2E publication migration fixture");

    // Running it again creates no duplicates: every artefact already there is skipped
    await page.goto("/migration-publications");
    await startAllMigration(page);
    await expectTallies(page, { artefact: ["18", "0", "10", "8"], file: ["23", "0", "23", "0"] });
    await expectSkipReasons(page, [
      ["Already in AI CaTH", "8", "13"],
      ["Test court in OG CaTH", "1", "0"],
      ["OG CaTH could not match the publication to a court", "1", "0"],
      ["Publication was not migrated", "0", "10"]
    ]);

    // Run history and the audit log record the runs
    await page.goto("/migration-publications");
    const historyRows = page.locator("#run-history tbody tr");
    await expect(historyRows.nth(0)).toContainText("Migration");
    await expect(historyRows.nth(0).locator(".govuk-tag--orange")).toHaveText("Completed with errors");
    await expect(historyRows.nth(0)).toContainText(adminEmail());
    await page.goto(`/audit-log-list?email=${encodeURIComponent(adminEmail())}`);
    const auditTable = page.locator("table.govuk-table");
    await expect(auditTable).toContainText("Migrate Publications Run Finished");
    await expect(auditTable).toContainText("Migrate Publications Dry Run");
    await expect(auditTable).toContainText("Migrate Publications Check For New Data");
    await expect(auditTable.getByText("Migrate Publications", { exact: true }).first()).toBeVisible();
  });

  test("system admin migrates an individual publication @nightly", async ({ page, browser }) => {
    await page.goto("/migration-publications");

    // Not in OG CaTH
    await startIndividual(page, UNKNOWN_ID);
    await page.waitForURL("**/migration-publications");
    await expect(page.locator(".govuk-error-summary")).toContainText("No publication found in OG CaTH with that artefact ID");
    await expect(page.getByLabel("OG CaTH artefact ID")).toHaveValue(UNKNOWN_ID);

    // An expired publication, left out of the earlier runs, previewed with its expected file
    await startIndividual(page, EXPIRED_ID);
    await page.waitForURL("**/migration-publications-confirm");
    await expect(page.locator("#og-publication")).toContainText(EXPIRED_ID);
    await expect(page.locator("#og-publication")).toContainText("CIVIL_AND_FAMILY_DAILY_CAUSE_LIST");
    await expect(page.locator("#expired-tag")).toContainText("Expired");
    await expect(page.locator("#og-files tbody tr")).toHaveCount(1);
    await expect(page.locator("#og-files")).toContainText("JSON publication");
    await expectNoAccessibilityViolations(page);

    // Welsh on the confirmation page
    await page.goto("/migration-publications-confirm?lng=cy");
    await expect(page.getByRole("button", { name: "Canslo" })).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await page.goto("/migration-publications-confirm?lng=en");

    await page.getByRole("button", { name: "Confirm and start migration" }).click();
    await page.waitForURL(RUN_ID_URL);
    await waitForRunToFinish(page);
    await expect(page.locator("#run-status .govuk-tag--green")).toHaveText("Completed");
    await expect(page.locator("#run-details")).toContainText(`Individual publication: ${EXPIRED_ID}`);
    await expectTallies(page, { artefact: ["1", "1", "0", "0"], file: ["1", "1", "0", "0"] });

    // Other roles cannot use the page
    const internalAdminContext = await browser.newContext();
    const internalAdminPage = await internalAdminContext.newPage();
    try {
      await internalAdminPage.goto("/admin-dashboard");
      await loginWithSSO(internalAdminPage, process.env.SSO_TEST_LOCAL_ADMIN_EMAIL!, process.env.SSO_TEST_LOCAL_ADMIN_PASSWORD!);
      await internalAdminPage.waitForURL("**/admin-dashboard");
      await internalAdminPage.goto("/migration-publications");
      await internalAdminPage.waitForURL("**/admin-dashboard");
      await expect(internalAdminPage.getByRole("heading", { level: 1 })).not.toHaveText("Publications");
    } finally {
      await internalAdminContext.close();
    }
  });
});

async function startIndividual(page: Page, artefactId: string) {
  await page.getByLabel("Individual publication").check();
  await page.getByLabel("OG CaTH artefact ID").fill(artefactId);
  await page.getByRole("button", { name: "Start migration" }).click();
}

async function startAllMigration(page: Page) {
  await page.goto("/migration-publications");
  await page.getByLabel("All publications").check();
  await page.getByRole("button", { name: "Start migration" }).click();
  await page.waitForURL("**/migration-publications-confirm");
  await expect(selectionValue(page, "Artefacts in OG CaTH")).toHaveText("18");
  await page.getByRole("button", { name: "Confirm and start migration" }).click();
  await page.waitForURL(RUN_ID_URL);
  await waitForRunToFinish(page);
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

async function expectTallies(page: Page, expected: { artefact: string[]; file: string[] }) {
  const rows = page.locator("#run-tallies tbody tr");
  await expect(rows.nth(0).locator("td")).toHaveText(expected.artefact);
  await expect(rows.nth(1).locator("td")).toHaveText(expected.file);
}

async function expectSkipReasons(page: Page, expected: [reason: string, artefacts: string, files: string][]) {
  const table = page.getByRole("table", { name: "Why records were skipped" });
  await expect(table.locator("tbody tr th")).toHaveText(expected.map(([reason]) => reason));
  await expect(table.locator("tbody tr td")).toHaveText(expected.flatMap(([, artefacts, files]) => [artefacts, files]));
}

function selectionValue(page: Page, key: string) {
  return page
    .locator("#selection .govuk-summary-list__row")
    .filter({ has: page.locator(".govuk-summary-list__key", { hasText: key }) })
    .locator(".govuk-summary-list__value");
}

async function summaryValue(page: Page, key: string): Promise<string> {
  const row = page.locator("#migration-summary .govuk-summary-list__row").filter({ has: page.locator(".govuk-summary-list__key", { hasText: key }) });
  return (await row.locator(".govuk-summary-list__value").innerText()).trim();
}

async function countCell(page: Page, record: string, column: "OG CaTH" | "AI CaTH"): Promise<string> {
  const row = page.locator("#migration-counts tbody tr").filter({ has: page.locator("th", { hasText: record }) });
  return (
    await row
      .locator("td")
      .nth(column === "OG CaTH" ? 0 : 1)
      .innerText()
  ).trim();
}

// GOV.UK Frontend's Radios script sets aria-expanded on a radio that controls a conditional reveal, which axe
// reports as aria-allowed-attr. Only that known third-party case is ignored, as in the migration-users spec.
const CONDITIONAL_RADIO = /^<input class="govuk-radios__input"[^>]*aria-controls="conditional-[^"]+"[^>]*aria-expanded="(true|false)"/;

async function expectNoAccessibilityViolations(page: Page) {
  const results = await axeCheck(page).analyze();
  const violations = results.violations.filter(
    (violation) => !(violation.id === "aria-allowed-attr" && violation.nodes.every((node) => CONDITIONAL_RADIO.test(node.html)))
  );
  expect(violations).toEqual([]);
}
