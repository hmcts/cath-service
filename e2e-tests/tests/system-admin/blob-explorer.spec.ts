import { stat } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { createUniqueTestLocation } from "../../utils/dynamic-test-data.js";
import { switchLanguage } from "../../utils/language-helpers.js";
import { loadListTypeFixture } from "../../utils/publication-payloads.js";
import { uploadTestPublication } from "../../utils/publication-upload.js";
import { loginWithSSO } from "../../utils/sso-helpers.js";
import { checkFlatFileExists } from "../../utils/test-support-api.js";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test.describe("Blob Explorer", () => {
  // Browse only this test's own court and publication; nobody subscribes to the court
  let court: { locationId: number; name: string };
  let artefactId: string;

  test.beforeAll(async () => {
    test.setTimeout(120_000);
    court = await createUniqueTestLocation({ namePrefix: "Blob Explorer Court" });
    ({ artefactId } = await uploadTestPublication({
      locationId: court.locationId,
      listTypeName: "CIVIL_AND_FAMILY_DAILY_CAUSE_LIST",
      payload: loadListTypeFixture("civil-and-family-daily-cause-list"),
      mirrorJsonToWeb: true
    }));

    // This list type generates both a PDF and an Excel file; wait for both so the download links are shown
    for (const extension of [".pdf", ".xlsx"]) {
      await expect.poll(async () => (await checkFlatFileExists(artefactId, extension)).exists, { timeout: 45000, intervals: [2000] }).toBe(true);
    }
  });

  test.beforeEach(async ({ page }) => {
    await page.goto("/system-admin-dashboard");
    await loginWithSSO(page, process.env.SSO_TEST_SYSTEM_ADMIN_EMAIL!, process.env.SSO_TEST_SYSTEM_ADMIN_PASSWORD!);
    await page.waitForURL("/system-admin-dashboard");
  });

  test("System admin can browse blob explorer locations and publications @nightly", async ({ page }) => {
    // STEP 1: Navigate from dashboard to Blob Explorer Locations
    await expect(page.getByRole("heading", { name: /System Admin Dashboard/i })).toBeVisible();

    // Find and click Blob Explorer tile
    const blobExplorerTile = page.locator(".admin-tile").getByRole("link", { name: "Blob Explorer", exact: true });
    await expect(blobExplorerTile).toBeVisible();
    await expect(blobExplorerTile).toContainText("Blob Explorer");
    await blobExplorerTile.click();

    // STEP 2: Verify Blob Explorer Locations page
    await expect(page).toHaveURL("/blob-view-locations");
    await expect(page.getByRole("heading", { name: /Blob Explorer Locations/i, level: 1 })).toBeVisible();

    // Check accessibility on locations page
    let accessibilityScanResults = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);

    // Test Welsh translation on locations page
    await switchLanguage(page, "cy");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Switch back to English
    await switchLanguage(page, "en");

    // STEP 3: Verify table structure
    const locationTable = page.locator("table.govuk-table");
    await expect(locationTable).toBeVisible();

    // Check table headers
    await expect(page.getByRole("columnheader", { name: "Location" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Number of publications per venue" })).toBeVisible();

    // Test keyboard navigation
    await page.keyboard.press("Tab");

    // STEP 4: Open this test's own court (a location is only listed once it has publications)
    await page.getByRole("link", { name: court.name, exact: true }).click();

    // STEP 5: Verify Publications page
    await expect(page).toHaveURL(new RegExp(`blob-view-publications.*locationId=${court.locationId}`));
    await expect(page.getByRole("heading", { name: /Blob Explorer Publications/i })).toBeVisible();

    // Check accessibility on publications page
    accessibilityScanResults = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);

    // Test Welsh on publications page
    await switchLanguage(page, "cy");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await switchLanguage(page, "en");

    // STEP 6: Verify publications table
    const publicationsTable = page.locator("table.govuk-table");
    await expect(publicationsTable).toBeVisible();

    // At 320px only the table region scrolls sideways, not the whole page
    const desktopViewport = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 640 });
    const hasPageHorizontalScroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(hasPageHorizontalScroll).toBe(false);

    // The scroll region can be reached with the keyboard
    const tableRegion = page.getByRole("region", { name: "Publications for this location" });
    await expect(tableRegion).toBeVisible();
    let isRegionFocused = false;
    for (let tabPresses = 0; tabPresses < 40 && !isRegionFocused; tabPresses++) {
      await page.keyboard.press("Tab");
      isRegionFocused = await tableRegion.evaluate((element) => element === document.activeElement);
    }
    expect(isRegionFocused).toBe(true);

    if (desktopViewport) {
      await page.setViewportSize(desktopViewport);
    }

    // STEP 7: Open this test's own artefact to view the JSON file page
    await page.getByRole("link", { name: artefactId, exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`blob-view-publication.*artefactId=${artefactId}`));
    await expect(page.getByRole("heading", { name: /Blob Explorer – JSON file/i })).toBeVisible();

    // Verify metadata summary list is visible
    const metadataSummaryList = page.locator(".govuk-summary-list").first();
    await expect(metadataSummaryList).toBeVisible();

    // STEP 8: The four resend actions are shown in order
    // Scoped to main because the cookie banner has its own button group
    const resendButtons = page.getByRole("main").locator(".govuk-button-group").getByRole("button");
    await expect(resendButtons).toHaveText(["Re-submit subscription", "Send to Courtel", "Send to third party subscribers", "Send subscription email"]);

    // STEP 9: Download both generated files (beforeAll waits until both exist)
    await expect(page.getByRole("heading", { name: "Generated files", level: 2 })).toBeVisible();
    await expectDownloadMatchesStoredFile(page, /^Download PDF \(.+\)$/, ".pdf");
    await expectDownloadMatchesStoredFile(page, /^Download Excel \(.+\)$/, ".xlsx");

    // Check accessibility on JSON file page
    accessibilityScanResults = await new AxeBuilder({ page }).withTags(WCAG_TAGS).disableRules(["region"]).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);

    // Test Welsh on JSON file page: the download links and resend buttons keep the language
    await switchLanguage(page, "cy");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Llwytho’r PDF \(.+\) i lawr$/ })).toHaveAttribute("href", /lng=cy/);
    await expect(page.getByRole("link", { name: /^Llwytho’r daenlen Excel \(.+\) i lawr$/ })).toHaveAttribute("href", /lng=cy/);
    accessibilityScanResults = await new AxeBuilder({ page }).withTags(WCAG_TAGS).disableRules(["region"]).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);
    await expect(resendButtons).toHaveCount(4);
    await expect(page.getByRole("button", { name: "[WELSH TRANSLATION REQUIRED: 'Send to Courtel']" })).toBeVisible();
    await page.getByRole("button", { name: "[WELSH TRANSLATION REQUIRED: 'Send to Courtel']" }).click();
    await expect(page).toHaveURL(/blob-view-subscription-resubmit-confirmation.*action=courtel.*lng=cy/);
    await expect(page.getByRole("heading", { level: 1, name: "[WELSH TRANSLATION REQUIRED: 'Confirm send to Courtel']" })).toBeVisible();
    accessibilityScanResults = await new AxeBuilder({ page }).withTags(WCAG_TAGS).disableRules(["region"]).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);
    await page.goto(`/blob-view-publication?artefactId=${artefactId}&lng=en`);

    // STEP 10: Send to Courtel, then Cancel back to the publication page without sending
    await page.getByRole("button", { name: "Send to Courtel" }).click();
    await expect(page).toHaveURL(new RegExp(`blob-view-subscription-resubmit-confirmation.*artefactId=${artefactId}.*action=courtel`));
    await expect(page.getByRole("heading", { level: 1, name: "Confirm send to Courtel" })).toBeVisible();
    await expect(page.getByRole("table")).toContainText(court.name);
    await page.getByRole("link", { name: "Cancel" }).click();
    await expect(page).toHaveURL(new RegExp(`blob-view-publication.*artefactId=${artefactId}`));
    await expect(page.getByRole("heading", { name: /Blob Explorer – JSON file/i })).toBeVisible();

    // STEP 11: Send subscription email on this test's own court; nobody subscribes, so nothing is sent
    await page.getByRole("button", { name: "Send subscription email" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Confirm send subscription email" })).toBeVisible();
    await page.getByRole("button", { name: "Confirm" }).click();
    await expect(page).toHaveURL(/blob-view-subscription-resubmit-confirmation.*action=email/);
    const errorSummary = page.locator(".govuk-error-summary");
    await expect(errorSummary).toContainText("No one is subscribed to this publication, so no emails were sent.");
    await expect(page).toHaveTitle(/^Error:/);
    await expect(page.getByRole("table")).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirm" })).toBeVisible();

    // Check accessibility on the confirmation page with the error shown
    accessibilityScanResults = await new AxeBuilder({ page }).withTags(WCAG_TAGS).disableRules(["region"]).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);

    await page.getByRole("link", { name: "Cancel" }).click();
    await expect(page).toHaveURL(new RegExp(`blob-view-publication.*artefactId=${artefactId}`));

    // Navigate back to locations
    await page.goto("/blob-view-locations");
    await expect(page).toHaveURL("/blob-view-locations");
  });

  async function expectDownloadMatchesStoredFile(page: Page, linkName: RegExp, extension: string) {
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: linkName }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe(`${artefactId}${extension}`);

    const stored = await checkFlatFileExists(artefactId, extension);
    const downloaded = await stat(await download.path());
    expect(downloaded.size).toBe(stored.sizeBytes);
  }
});
