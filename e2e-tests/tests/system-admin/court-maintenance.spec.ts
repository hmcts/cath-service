import { expect, type Locator, type Page, test } from "@playwright/test";
import { selectAutocompleteOption } from "../../utils/autocomplete-helpers.js";
import { axeCheck } from "../../utils/axe-helper.js";
import { createUniqueTestLocation, generateTestId } from "../../utils/dynamic-test-data.js";
import { findUnusedCsvLocationId } from "../../utils/location-csv.js";
import { loginWithSSO } from "../../utils/sso-helpers.js";
import { prefixName } from "../../utils/test-prefix.js";
import { deleteTestLocation, getTestLocations } from "../../utils/test-support-api.js";

// Admin pages have no language toggle, so Welsh is requested with ?lng=cy. The locale sticks in the session, so every
// Welsh check is followed by a ?lng=en visit to put the journey back into English
const WELSH_PLACEHOLDER = "[WELSH TRANSLATION REQUIRED:";
const MAX_AUDIT_ROWS_CHECKED = 10;
// Enough presses to get past the header, service navigation and every checkbox on the longest page
const MAX_TAB_PRESSES = 120;

async function expectNoAxeViolations(page: Page) {
  const results = await axeCheck(page).analyze();
  expect(results.violations).toEqual([]);
}

// GOV.UK Frontend's conditional reveal adds aria-expanded to the "Yes" radio input, which axe 4.13 reports as
// aria-allowed-attr. That markup is the design system's, not ours, so only that rule is skipped, only on this page
async function expectNoAxeViolationsOnProvenancePage(page: Page) {
  const results = await axeCheck(page).disableRules(["target-size", "aria-allowed-attr"]).analyze();
  expect(results.violations).toEqual([]);
}

// Moves focus with Tab only, as a keyboard user would, until the target has focus
async function tabTo(page: Page, target: Locator) {
  for (let press = 0; press < MAX_TAB_PRESSES; press++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) {
      return;
    }
  }
  throw new Error(`Could not reach ${target} with the Tab key`);
}

async function pressContinue(page: Page, name = "Continue") {
  await tabTo(page, page.getByRole("button", { name }));
  await page.keyboard.press("Enter");
}

// A redirect after a POST keeps the fragment left by an error summary link, so step URLs are matched on the path
async function expectPath(page: Page, path: string) {
  await expect(page).toHaveURL(new RegExp(`${path.replace(/[?]/g, "\\?")}(#.*)?$`));
}

async function expectErrorSummaryLinksTo(page: Page, linkText: string, fieldId: string) {
  const link = page.locator(".govuk-error-summary").getByRole("link", { name: linkText });
  await expect(link).toHaveAttribute("href", `#${fieldId}`);
  await link.click();
  await expect(page.locator(`#${fieldId}`)).toBeFocused();
}

async function findLocationsNamed(name: string) {
  const locations = (await getTestLocations()) as { locationId: number; name: string }[];
  return locations.filter((location) => location.name === name);
}

// The list shows the action in display form ("Add Court"); the newest entries come first, but another run may have
// saved a court since, so each entry is opened until the one for this court is found
async function expectAuditEntry(page: Page, action: string, actionLabel: string, locationId: number) {
  const listUrl = `/audit-log-list?actions=${action}`;
  await page.goto(listUrl);
  const rows = page.getByRole("row").filter({ has: page.getByRole("cell", { name: actionLabel, exact: true }) });
  await expect(rows.first()).toBeVisible();

  const rowCount = Math.min(await rows.count(), MAX_AUDIT_ROWS_CHECKED);
  for (let index = 0; index < rowCount; index++) {
    await rows.nth(index).getByRole("link", { name: "View" }).click();
    // isVisible() does not wait, so wait for the detail page or it checks the list page that is still showing
    await page.waitForURL(/\/audit-log-detail/);
    if (await page.getByText(`Location ID: ${locationId}`).isVisible()) {
      return;
    }
    await page.goto(listUrl);
  }
  throw new Error(`No ${action} audit entry found for location ID ${locationId}`);
}

test.describe("Court maintenance", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/system-admin-dashboard");
    await loginWithSSO(page, process.env.SSO_TEST_SYSTEM_ADMIN_EMAIL!, process.env.SSO_TEST_SYSTEM_ADMIN_PASSWORD!);
    await page.waitForURL("/system-admin-dashboard");
  });

  test("A System Admin adds a court or tribunal @nightly", async ({ page, browser }) => {
    const testId = generateTestId();
    const courtName = prefixName(`Add Court E2E ${testId}`);
    const welshCourtName = prefixName(`Llys Ychwanegu E2E ${testId}`);
    const renamedCourtName = `${courtName} Renamed`;
    const referenceId = prefixName(`SNL-add-${testId}`);
    const locationId = await findUnusedCsvLocationId();
    const [existingCourt] = (await getTestLocations()) as { locationId: number; name: string }[];

    // Hub tile starts the journey
    await page.goto("/reference-data");
    await page.getByRole("link", { name: /Add a court or tribunal/ }).click();
    await expectPath(page, "/add-court-details");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add a court or tribunal");
    await expect(page.locator("#locationId-hint")).toHaveText(/The highest location ID in use is \d+/);

    // Page 1 submitted empty: every required field has a linked error
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator(".govuk-error-summary")).toBeVisible();
    await expectErrorSummaryLinksTo(page, "Enter a location ID", "locationId");
    await expectErrorSummaryLinksTo(page, "Enter the court or tribunal name", "name");
    await expectErrorSummaryLinksTo(page, "Enter the Welsh court or tribunal name", "welshName");
    await expectNoAxeViolations(page);

    // An ID already in use names the court using it and keeps the other answers
    await page.getByLabel("Location ID").fill(String(existingCourt.locationId));
    await page.getByLabel("Court or tribunal name", { exact: true }).fill(courtName);
    await page.getByLabel("Welsh court or tribunal name").fill(welshCourtName);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator(".govuk-error-summary")).toContainText(`Location ID ${existingCourt.locationId} is already used by ${existingCourt.name}`);
    await expect(page.getByLabel("Court or tribunal name", { exact: true })).toHaveValue(courtName);
    await expect(page.getByLabel("Welsh court or tribunal name")).toHaveValue(welshCourtName);

    // The same error in Welsh, checked with axe
    await page.goto("/add-court-details?lng=cy");
    await page.locator("#locationId").fill(String(existingCourt.locationId));
    await page.locator("#name").fill(courtName);
    await page.locator("#welshName").fill(welshCourtName);
    await page.locator("form button.govuk-button").click();
    await expect(page.locator(".govuk-error-summary")).toContainText(WELSH_PLACEHOLDER);
    await expect(page.locator(".govuk-error-summary")).toContainText(`Location ID ${existingCourt.locationId} is already used by`);
    await expectNoAxeViolations(page);
    await page.goto("/add-court-details?lng=en");

    // Pages 1 to 5 are completed with the keyboard only
    await tabTo(page, page.getByLabel("Location ID"));
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(String(locationId));
    await page.keyboard.press("Tab");
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(courtName);
    await page.keyboard.press("Tab");
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(welshCourtName);
    await page.keyboard.press("Tab");
    await page.keyboard.type("add-court-e2e@test.hmcts.net");
    await page.keyboard.press("Enter");
    await expectPath(page, "/add-court-regions");

    // Page 2: checked with axe, then nothing ticked gives a fieldset error; one region posts a single value
    await expectNoAxeViolations(page);
    await pressContinue(page);
    await expect(page.locator(".govuk-error-summary")).toContainText("Select at least one region");
    await expectNoAxeViolations(page);
    const firstRegion = page.getByRole("checkbox").first();
    await tabTo(page, firstRegion);
    await page.keyboard.press("Space");
    await expect(firstRegion).toBeChecked();
    await pressContinue(page);
    await expectPath(page, "/add-court-sub-jurisdictions");

    // Page 3: checked with axe before and after an empty submit
    await expectNoAxeViolations(page);
    await pressContinue(page);
    await expect(page.locator(".govuk-error-summary")).toContainText("Select at least one sub-jurisdiction");
    await expectNoAxeViolations(page);
    const firstSubJurisdiction = page.getByRole("checkbox").first();
    await tabTo(page, firstSubJurisdiction);
    await page.keyboard.press("Space");
    await expect(firstSubJurisdiction).toBeChecked();
    await pressContinue(page);
    await expectPath(page, "/add-court-provenance");

    // Page 4: there is no yes or no question, the reference fields are shown straight away and a partial reference
    // errors on each missing field
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Select provenance reference");
    await expect(page.getByRole("radio", { name: "Yes" })).toHaveCount(0);
    await expectNoAxeViolationsOnProvenancePage(page);
    await tabTo(page, page.getByLabel("Provenance location ID"));
    await page.keyboard.type(referenceId);
    await pressContinue(page);
    await expect(page.locator(".govuk-error-summary")).toContainText("Select a provenance");
    await expect(page.locator(".govuk-error-summary")).toContainText("Select a location type");
    await expectNoAxeViolationsOnProvenancePage(page);
    await page.getByRole("radio", { name: "SNL" }).check();
    await page.getByRole("radio", { name: "Venue", exact: true }).check();
    await pressContinue(page);
    await expectPath(page, "/add-court-check");

    // Check location details lists every answer; Change on the name returns here
    const summary = page.locator(".govuk-summary-list");
    await expect(summary).toContainText(String(locationId));
    await expect(summary).toContainText(courtName);
    await expect(summary).toContainText(welshCourtName);
    await expect(summary).toContainText("add-court-e2e@test.hmcts.net");
    await expect(page.locator(".govuk-summary-list__row").filter({ hasText: "Provenance reference" })).toContainText(referenceId);
    await expectNoAxeViolations(page);
    await tabTo(page, page.getByRole("link", { name: "Change Court or tribunal name" }));
    await page.keyboard.press("Enter");
    await expectPath(page, "/add-court-details?change=true");
    await tabTo(page, page.getByLabel("Court or tribunal name", { exact: true }));
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(renamedCourtName);
    await page.keyboard.press("Enter");
    await expectPath(page, "/add-court-check");
    await expect(summary).toContainText(renamedCourtName);

    // Save with the keyboard, then a reload shows the same panel without adding the court again
    await pressContinue(page, "Add court");
    await expectPath(page, "/add-court-success");
    const panel = page.locator(".govuk-panel");
    await expect(panel).toContainText("Court added");
    await expect(panel).toContainText(renamedCourtName);
    await expect(panel).not.toContainText("Location ID");
    await expect(page.locator(".govuk-inset-text")).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.reload();
    await expect(panel).toContainText(renamedCourtName);
    expect(await findLocationsNamed(renamedCourtName)).toHaveLength(1);

    // The court is public in English and Welsh
    await page.goto("/courts-tribunals-list?lng=en");
    await expect(page.getByRole("link", { name: renamedCourtName })).toBeVisible();
    await page.goto("/courts-tribunals-list?lng=cy");
    await expect(page.getByRole("link", { name: welshCourtName })).toBeVisible();
    await page.goto("/courts-tribunals-list?lng=en");

    await expectAuditEntry(page, "ADD_COURT", "Add Court", locationId);

    // A local admin is refused on GET and POST, and nothing is written
    const localAdminContext = await browser.newContext({ ignoreHTTPSErrors: true });
    const localAdminPage = await localAdminContext.newPage();
    await localAdminPage.goto("/admin-dashboard");
    await loginWithSSO(localAdminPage, process.env.SSO_TEST_LOCAL_ADMIN_EMAIL!, process.env.SSO_TEST_LOCAL_ADMIN_PASSWORD!);
    await localAdminPage.goto("/add-court-details?new=true");
    await expect(localAdminPage).toHaveURL(/\/admin-dashboard/);
    const locationCountBefore = (await getTestLocations()).length;
    const response = await localAdminContext.request.post("/add-court-check", { form: {}, maxRedirects: 0 });
    expect(response.status()).toBe(302);
    expect(response.headers().location).toContain("/admin-dashboard");
    expect((await getTestLocations()).length).toBe(locationCountBefore);
    await localAdminContext.close();
  });

  test("A System Admin updates a court or tribunal @nightly", async ({ page }) => {
    const testId = generateTestId();
    const ownReferenceId = prefixName(`SNL-upd-${testId}`);
    const clashingReferenceId = prefixName(`SNL-clash-${testId}`);
    const keptReferenceId = prefixName(`SNL-kept-${testId}`);
    const newReferenceId = prefixName(`SNL-new-${testId}`);
    const discardedReferenceId = prefixName(`SNL-discard-${testId}`);
    const court = await createUniqueTestLocation({
      namePrefix: "Update Court E2E",
      locationReferences: [
        { provenance: "SNL", provenanceLocationId: ownReferenceId },
        { provenance: "SNL", provenanceLocationId: keptReferenceId }
      ]
    });
    const otherCourt = await createUniqueTestLocation({
      namePrefix: "Other Court E2E",
      locationReferences: [{ provenance: "SNL", provenanceLocationId: clashingReferenceId }]
    });
    const deletedCourt = await createUniqueTestLocation({ namePrefix: "Deleted Court E2E" });

    // A deep link without journey state goes to the search
    await page.goto("/update-court-check");
    await expectPath(page, "/update-court-search");

    // Hub tile, then an empty search gives an error
    await page.goto("/reference-data");
    await page.getByRole("link", { name: /Update a court or tribunal/ }).click();
    await expectPath(page, "/update-court-search");
    await expectNoAxeViolations(page);
    await pressContinue(page);
    await expect(page.locator(".govuk-error-summary")).toContainText("Court or tribunal name must be 3 characters or more");
    await expectNoAxeViolations(page);

    // A court deleted by someone else mid-journey gives "Court not found" with a way back to the search
    const search = page.getByRole("combobox", { name: "Search for a court or tribunal by name" });
    expect(await selectAutocompleteOption(page, search, deletedCourt.name)).toBe(String(deletedCourt.locationId));
    await pressContinue(page);
    await expectPath(page, "/update-court-details");
    await deleteTestLocation(deletedCourt.locationId);
    await pressContinue(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Court not found");
    await expectNoAxeViolations(page);
    await page.getByRole("link", { name: "Search for a court or tribunal" }).click();
    await expectPath(page, "/update-court-search");

    // The search and selection by keyboard only: type, arrow to the option, Enter, then Continue.
    // Each keystroke sends a search and search-autocomplete.ts applies the answers in arrival order, so the last key is
    // typed once the earlier searches have settled; otherwise a late answer for a shorter query can replace the list
    await tabTo(page, search);
    await page.keyboard.type(court.name.slice(0, -1));
    await page.waitForLoadState("networkidle");
    await page.keyboard.type(court.name.slice(-1));
    await expect(page.getByRole("option")).toHaveCount(1);
    await expect(page.getByRole("option", { name: court.name })).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(search).toHaveValue(court.name);
    await pressContinue(page);

    // Page 1 is pre-filled and the ID is text, not an input
    await expectPath(page, "/update-court-details");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Update ${court.name}`);
    await expect(page.locator("input#locationId")).toHaveCount(0);
    await expect(page.locator(".govuk-summary-list")).toContainText(String(court.locationId));
    await expect(page.getByLabel("Court or tribunal name", { exact: true })).toHaveValue(court.name);

    // Another court's name is refused, also in Welsh
    await page.getByLabel("Court or tribunal name", { exact: true }).fill(otherCourt.name);
    await page.getByRole("button", { name: "Continue" }).click();
    await expectErrorSummaryLinksTo(page, "Another court or tribunal already has this name", "name");
    await page.goto("/update-court-details?lng=cy");
    await page.locator("#name").fill(otherCourt.name);
    await page.locator("form button.govuk-button").click();
    await expect(page.locator(".govuk-error-summary")).toContainText(WELSH_PLACEHOLDER);
    await expectNoAxeViolations(page);
    await page.goto("/update-court-details?lng=en");

    // The court's own name is accepted; change the contact number
    await page.getByLabel("Court or tribunal name", { exact: true }).fill(court.name);
    await page.getByLabel("Contact number (optional)").fill("02920 123456");
    await page.getByRole("button", { name: "Continue" }).click();

    // Pages 2 and 3 are pre-filled
    await expectPath(page, "/update-court-regions");
    await expect(page.getByRole("checkbox", { checked: true }).first()).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole("button", { name: "Continue" }).click();
    await expectPath(page, "/update-court-sub-jurisdictions");
    await expect(page.getByRole("checkbox", { checked: true }).first()).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole("button", { name: "Continue" }).click();

    // Page 4 lists both references with a Remove link each; removing one keeps the other
    await expectPath(page, "/update-court-provenance");
    const references = page.getByRole("table");
    await expect(references).toContainText(ownReferenceId);
    await expect(references).toContainText(keptReferenceId);
    await expect(page.getByRole("radio", { name: "Yes" })).toHaveCount(0);
    await expect(page.locator(".govuk-hint")).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.getByRole("button", { name: `Remove SNL reference ${ownReferenceId}` }).click();
    await expectPath(page, "/update-court-provenance");
    await expect(references).not.toContainText(ownReferenceId);
    await expect(references).toContainText(keptReferenceId);

    // Add another: a reference held by another court is refused, then two are added and one of them removed again
    await page.getByRole("button", { name: "Add another provenance" }).click();
    await expectPath(page, "/update-court-add-provenance");
    await expectNoAxeViolationsOnProvenancePage(page);
    await page.getByRole("radio", { name: "SNL" }).check();
    await page.getByLabel("Provenance location ID").fill(clashingReferenceId);
    await page.getByRole("radio", { name: "Venue", exact: true }).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await expectErrorSummaryLinksTo(page, `This provenance reference is already used by ${otherCourt.name}`, "provenanceLocationId");
    await expectNoAxeViolationsOnProvenancePage(page);
    await page.getByLabel("Provenance location ID").fill(newReferenceId);
    await page.getByRole("button", { name: "Continue" }).click();
    await expectPath(page, "/update-court-provenance");
    await expect(references).toContainText(newReferenceId);

    await page.getByRole("button", { name: "Add another provenance" }).click();
    await page.getByRole("radio", { name: "SNL" }).check();
    await page.getByLabel("Provenance location ID").fill(discardedReferenceId);
    await page.getByRole("radio", { name: "Venue", exact: true }).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(references).toContainText(discardedReferenceId);
    await page.getByRole("button", { name: `Remove SNL reference ${discardedReferenceId}` }).click();
    await expect(references).not.toContainText(discardedReferenceId);
    await expect(references).toContainText(keptReferenceId);
    await expect(references).toContainText(newReferenceId);
    await expectNoAxeViolations(page);
    await page.getByRole("button", { name: "Continue" }).click();

    // Check location details shows the contact number, the removal and the new reference
    await expectPath(page, "/update-court-check");
    const summary = page.locator(".govuk-summary-list");
    await expect(summary).toContainText("02920 123456");
    await expect(page.locator(".govuk-summary-list__row").filter({ hasText: "Provenance references to remove" })).toContainText(ownReferenceId);
    await expect(page.locator(".govuk-summary-list__row").filter({ hasText: "New provenance references" })).toContainText(newReferenceId);
    await expectNoAxeViolations(page);
    await page.getByRole("button", { name: "Save changes" }).click();

    await expectPath(page, "/update-court-success");
    await expect(page.locator(".govuk-panel")).toContainText("Court updated");
    await expect(page.locator(".govuk-panel")).not.toContainText("Location ID");
    await expect(page.locator(".govuk-inset-text")).toHaveCount(0);
    await expectNoAxeViolations(page);

    // The saved court shows the new contact number and only the new reference
    await page.goto("/update-court-search");
    await selectAutocompleteOption(page, page.getByRole("combobox", { name: "Search for a court or tribunal by name" }), court.name);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByLabel("Contact number (optional)")).toHaveValue("02920 123456");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("table")).toContainText(newReferenceId);
    await expect(page.getByRole("table")).toContainText(keptReferenceId);
    await expect(page.getByRole("table")).not.toContainText(ownReferenceId);
    await expect(page.getByRole("table")).not.toContainText(discardedReferenceId);

    await expectAuditEntry(page, "UPDATE_COURT", "Update Court", court.locationId);
  });
});
