import { expect, test } from "@playwright/test";
import { axeCheck } from "../utils/axe-helper.js";
import { createUniqueTestJurisdiction, generateTestId } from "../utils/dynamic-test-data.js";
import { prefixName } from "../utils/test-prefix.js";
import { createTestLocation, createTestUserCommunication, seedSubJurisdictions } from "../utils/test-support-api.js";

// Far above the fixed ids in location-data.ts, so the upsert can never overwrite a real sub-jurisdiction
const TEST_SUB_JURISDICTION_ID_BASE = 1_000_000_000;

test.describe("Summary of publications communication banner", () => {
  test("venue and jurisdiction communications show only on the matching courts' summary pages, in English and Welsh", async ({ page }) => {
    // Arrange: a test-only sub-jurisdiction and three test-owned courts, so no other spec's court can match
    const testId = generateTestId();
    const jurisdiction = await createUniqueTestJurisdiction();
    const subJurisdictionId = TEST_SUB_JURISDICTION_ID_BASE + Math.floor(Math.random() * 1_000_000_000);
    await seedSubJurisdictions([
      {
        subJurisdictionId,
        name: prefixName(`Banner Sub-jurisdiction ${testId}`),
        welshName: prefixName(`Is-awdurdodaeth Baner ${testId}`),
        jurisdictionId: jurisdiction.jurisdictionId
      }
    ]);
    const courtA = await createTestLocation({
      name: prefixName(`Banner Court A ${testId}`),
      welshName: prefixName(`Llys Baner A ${testId}`),
      subJurisdictionIds: [subJurisdictionId]
    });
    const courtB = await createTestLocation({
      name: prefixName(`Banner Court B ${testId}`),
      welshName: prefixName(`Llys Baner B ${testId}`),
      subJurisdictionIds: []
    });
    const courtC = await createTestLocation({
      name: prefixName(`Banner Court C ${testId}`),
      welshName: prefixName(`Llys Baner C ${testId}`),
      subJurisdictionIds: [subJurisdictionId]
    });

    const venueCommunication = await createTestUserCommunication({
      communicationType: "VENUE",
      message: `Court A is closed tomorrow ${testId}`,
      welshMessage: `Mae Llys A ar gau yfory ${testId}`,
      locationIds: [courtA.locationId]
    });
    const jurisdictionCommunication = await createTestUserCommunication({
      communicationType: "JURISDICTION",
      message: `Hearings in this jurisdiction are delayed ${testId}`,
      welshMessage: `Mae gwrandawiadau yn yr awdurdodaeth hon wedi'u gohirio ${testId}`,
      subJurisdictionIds: [subJurisdictionId]
    });

    // Court A: both the venue and the jurisdiction messages, in one banner inside the main content
    await page.goto(`/summary-of-publications?locationId=${courtA.locationId}&lng=en`);
    const banner = page.getByRole("main").getByRole("region", { name: "Important" }).filter({ hasText: venueCommunication.message });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(jurisdictionCommunication.message);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(courtA.name);

    const accessibilityResults = await axeCheck(page).analyze();
    expect(accessibilityResults.violations).toEqual([]);

    // Court A in Welsh: Welsh title and Welsh messages
    await page.goto(`/summary-of-publications?locationId=${courtA.locationId}&lng=cy`);
    const welshBanner = page.getByRole("region", { name: "Pwysig" }).filter({ hasText: venueCommunication.welshMessage });
    await expect(welshBanner).toBeVisible();
    await expect(welshBanner).toContainText(jurisdictionCommunication.welshMessage as string);
    await expect(welshBanner).not.toContainText(venueCommunication.message);

    const welshAccessibilityResults = await axeCheck(page).analyze();
    expect(welshAccessibilityResults.violations).toEqual([]);

    // Court C shares the sub-jurisdiction: only the jurisdiction message
    await page.goto(`/summary-of-publications?locationId=${courtC.locationId}&lng=en`);
    await expect(page.getByText(jurisdictionCommunication.message)).toBeVisible();
    await expect(page.getByText(venueCommunication.message)).toHaveCount(0);

    // Court B has neither: no targeted message
    await page.goto(`/summary-of-publications?locationId=${courtB.locationId}&lng=en`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(courtB.name);
    await expect(page.getByText(jurisdictionCommunication.message)).toHaveCount(0);
    await expect(page.getByText(venueCommunication.message)).toHaveCount(0);
  });
});
