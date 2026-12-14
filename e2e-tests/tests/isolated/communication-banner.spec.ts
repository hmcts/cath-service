import { expect, type Page, test } from "@playwright/test";
import { axeCheck } from "../../utils/axe-helper.js";
import { createUniqueTestLocation, generateTestId } from "../../utils/dynamic-test-data.js";
import { loginWithSSO } from "../../utils/sso-helpers.js";
import { createTestUserCommunication } from "../../utils/test-support-api.js";
import { createVerifiedTestUser, loginAsTestUser } from "../../utils/verified-user-helpers.js";

// The local web server disables the all-users cache. Each deployed pod caches for up to 60s, and
// consecutive pages can land on different pods, so every all-users assertion polls for longer than that
const IS_DEPLOYED = !!process.env.CATH_SERVICE_WEB_URL;
const ALL_USERS_TIMEOUT_MS = IS_DEPLOYED ? 90_000 : 10_000;

test.describe("Communication banner", () => {
  test("a public visitor sees an all-users communication on every page, in English and Welsh", async ({ page }) => {
    test.setTimeout(IS_DEPLOYED ? 360_000 : 60_000);
    const testId = generateTestId();
    const court = await createUniqueTestLocation({ namePrefix: "Banner Court" });
    const communication = await createTestUserCommunication({
      communicationType: "ALL_USERS",
      message: `Planned maintenance tonight ${testId}`,
      welshMessage: `Gwaith cynnal a chadw heno ${testId}`
    });

    await expectBannerMessage(page, "/?lng=en", "Important", communication.message);
    const homeAccessibilityResults = await axeCheck(page).analyze();
    expect(homeAccessibilityResults.violations).toEqual([]);

    for (const url of ["/search", `/summary-of-publications?locationId=${court.locationId}`, `/page-that-does-not-exist-${testId}`]) {
      await expectBannerMessage(page, url, "Important", communication.message);
    }

    await expectBannerMessage(page, "/search?lng=cy", "Pwysig", communication.welshMessage as string);
    await expect(page.getByText(communication.message)).toHaveCount(0);
    const welshAccessibilityResults = await axeCheck(page).analyze();
    expect(welshAccessibilityResults.violations).toEqual([]);

    // A communication with no Welsh message falls back to English under the Welsh locale
    const englishOnly = await createTestUserCommunication({ communicationType: "ALL_USERS", message: `New lists are available ${testId}` });
    await expectBannerMessage(page, "/search?lng=cy", "Pwysig", englishOnly.message);
    await expect(page.getByRole("region", { name: "Pwysig" }).filter({ hasText: englishOnly.message })).toContainText(communication.welshMessage as string);
  });

  test("a signed-in user sees role and provenance communications on their dashboard only", async ({ page, browser }) => {
    const testId = generateTestId();
    const verifiedRole = await createTestUserCommunication({
      communicationType: "USER_ROLE",
      message: `Verified users: new subscriptions page ${testId}`,
      welshMessage: `Defnyddwyr wedi'u dilysu: tudalen tanysgrifiadau newydd ${testId}`,
      userRoles: ["VERIFIED"]
    });
    const crimeProvenance = await createTestUserCommunication({
      communicationType: "USER_PROVENANCE",
      message: `Crime IdAM users: sign-in changes ${testId}`,
      userProvenances: ["CRIME_IDAM"]
    });
    const systemAdminRole = await createTestUserCommunication({
      communicationType: "USER_ROLE",
      message: `System admins: release tonight ${testId}`,
      userRoles: ["SYSTEM_ADMIN"]
    });

    // Crime IdAM verified user: both the role and the provenance message, in one banner
    await loginAsTestUser(page, await createVerifiedTestUser({ provenance: "CRIME_IDAM", label: "banner-crime" }));
    await page.goto("/account-home?lng=en");
    const banner = page.getByRole("region", { name: "Important" }).filter({ hasText: verifiedRole.message });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(crimeProvenance.message);
    await expect(page.getByText(systemAdminRole.message)).toHaveCount(0);
    const accessibilityResults = await axeCheck(page).analyze();
    expect(accessibilityResults.violations).toEqual([]);

    await page.goto("/account-home?lng=cy");
    const welshBanner = page.getByRole("region", { name: "Pwysig" }).filter({ hasText: verifiedRole.welshMessage });
    await expect(welshBanner).toBeVisible();
    // No Welsh message was given for the provenance communication, so it falls back to English
    await expect(welshBanner).toContainText(crimeProvenance.message);
    const welshAccessibilityResults = await axeCheck(page).analyze();
    expect(welshAccessibilityResults.violations).toEqual([]);

    // Targeted communications are for the dashboard only
    await page.goto("/search?lng=en");
    await expect(page.getByText(verifiedRole.message)).toHaveCount(0);
    await expect(page.getByText(crimeProvenance.message)).toHaveCount(0);

    // CFT IdAM verified user: the role message but not the Crime IdAM provenance message
    const cftContext = await browser.newContext({ ignoreHTTPSErrors: true });
    const cftPage = await cftContext.newPage();
    await loginAsTestUser(cftPage, await createVerifiedTestUser({ provenance: "CFT_IDAM", label: "banner-cft" }));
    await cftPage.goto("/account-home?lng=en");
    await expect(cftPage.getByText(verifiedRole.message)).toBeVisible();
    await expect(cftPage.getByText(crimeProvenance.message)).toHaveCount(0);
    await cftContext.close();

    // System admin: the system admin role message, without the verified or provenance messages
    const adminContext = await browser.newContext({ ignoreHTTPSErrors: true });
    const adminPage = await adminContext.newPage();
    await adminPage.goto("/system-admin-dashboard");
    await loginWithSSO(adminPage, process.env.SSO_TEST_SYSTEM_ADMIN_EMAIL!, process.env.SSO_TEST_SYSTEM_ADMIN_PASSWORD!);
    await adminPage.waitForURL("/system-admin-dashboard");
    await expect(adminPage.getByRole("region", { name: "Important" }).filter({ hasText: systemAdminRole.message })).toBeVisible();
    await expect(adminPage.getByText(verifiedRole.message)).toHaveCount(0);
    await expect(adminPage.getByText(crimeProvenance.message)).toHaveCount(0);
    const adminAccessibilityResults = await axeCheck(adminPage).analyze();
    expect(adminAccessibilityResults.violations).toEqual([]);
    await adminContext.close();
  });
});

async function expectBannerMessage(page: Page, url: string, title: string, message: string): Promise<void> {
  await expect(async () => {
    await page.goto(url);
    await expect(page.getByRole("main").getByRole("region", { name: title }).filter({ hasText: message })).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: ALL_USERS_TIMEOUT_MS });
}
