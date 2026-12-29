import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { clickCardBelowHeading } from "../../utils/card-helpers.js";
import { createVerifiedTestUser, loginAsTestUser } from "../../utils/verified-user-helpers.js";

test.describe("Account Home", () => {
  test("verified user can view account home and navigate to all sections with Welsh and accessibility", async ({ page }) => {
    // STEP 1: Log in as this test's own verified user (location 9 below is only read through the SJP tile)
    await loginAsTestUser(page, await createVerifiedTestUser({ label: "account-home" }));
    await page.goto("/account-home");
    await expect(page).toHaveURL(/\/account-home/);

    // STEP 2: Verify page title and main heading
    await expect(page).toHaveTitle(/Dashboard - Your account/i);
    const heading = page.locator("h1");
    await expect(heading).toBeVisible();
    await expect(heading).toHaveText("Your account");

    // STEP 3: Verify three account section tiles exist
    const sectionBoxes = page.locator(".verified-tile");
    await expect(sectionBoxes).toHaveCount(3);

    // STEP 4: Verify Court and Tribunal Hearings section
    const courtSection = sectionBoxes.nth(0);
    await expect(courtSection.locator("h2")).toHaveText("Court and tribunal hearings");
    await expect(courtSection.locator("p.verified-tile-description")).toHaveText("View time, location, type of hearings and more.");
    const courtLink = courtSection.getByRole("link");
    await expect(courtLink).toHaveCount(1);
    await expect(courtLink).toHaveAccessibleName("Court and tribunal hearings");
    await expect(courtLink).toHaveAttribute("href", "/search");

    // STEP 5: Verify Single Justice Procedure Cases section
    const sjpSection = sectionBoxes.nth(1);
    await expect(sjpSection.locator("h2")).toHaveText("Single Justice Procedure cases");
    await expect(sjpSection.locator("p.verified-tile-description")).toContainText("Cases ready to be decided by a magistrate");
    const sjpLink = sjpSection.getByRole("link");
    await expect(sjpLink).toHaveCount(1);
    await expect(sjpLink).toHaveAccessibleName("Single Justice Procedure cases");
    await expect(sjpLink).toHaveAttribute("href", "/summary-of-publications?locationId=9");

    // STEP 6: Verify Email Subscriptions section
    const emailSection = sectionBoxes.nth(2);
    await expect(emailSection.locator("h2")).toHaveText("Email subscriptions");
    await expect(emailSection.locator("p.verified-tile-description")).toContainText("Get emails about hearings");
    const emailLink = emailSection.getByRole("link");
    await expect(emailLink).toHaveCount(1);
    await expect(emailLink).toHaveAccessibleName("Email subscriptions");
    await expect(emailLink).toHaveAttribute("href", "/subscription-management");

    // STEP 7: Test accessibility
    const accessibilityScanResults = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);

    // STEP 8: Test Welsh content
    await page.goto("/account-home?lng=cy");
    await expect(page.locator("h1")).toHaveText("Eich cyfrif");
    await expect(sectionBoxes.nth(0).locator("h2")).toHaveText("Gwrandawiadau llys a thribiwnlys");
    await expect(sectionBoxes.nth(1).locator("h2")).toHaveText("Achosion Gweithdrefn Ynad Unigol");
    await expect(sectionBoxes.nth(2).locator("h2")).toHaveText("Tanysgrifiadau e-bost");

    // Welsh descriptions
    await expect(sectionBoxes.nth(0).locator("p.verified-tile-description")).toHaveText("Gweld amser, lleoliad, math o wrandawiadau a mwy.");
    await expect(sectionBoxes.nth(2).locator("p.verified-tile-description")).toContainText("Cael e-byst am wrandawiadau");

    // STEP 8b: Reflow - at 320px wide the tiles stack with no horizontal scrolling (WCAG 1.4.10), in Welsh and English
    await page.setViewportSize({ width: 320, height: 800 });
    for (const lng of ["cy", "en"]) {
      await page.goto(`/account-home?lng=${lng}`);
      const hasHorizontalScroll = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(hasHorizontalScroll).toBe(false);
      for (let i = 0; i < 3; i++) {
        await expect(sectionBoxes.nth(i)).toBeVisible();
      }
      const narrowAccessibilityScanResults = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
      expect(narrowAccessibilityScanResults.violations).toEqual([]);
    }
    await clickCardBelowHeading(sectionBoxes.nth(2));
    await expect(page).toHaveURL("/subscription-management");
    await page.setViewportSize({ width: 1280, height: 720 });

    // STEP 9: Verified banner shown after media verification redirects back with ?verified=true
    await page.goto("/account-home?verified=true&lng=en");
    // Scoped to the verified banner's text: a live communication banner is also titled "Important"
    const verifiedBanner = page.getByRole("region", { name: "Important" }).filter({ hasText: "Your account has been verified." });
    await expect(verifiedBanner).toBeVisible();
    await expect(verifiedBanner).toContainText("Your account has been verified.");
    const bannerAccessibilityResults = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
    expect(bannerAccessibilityResults.violations).toEqual([]);

    await page.goto("/account-home?verified=true&lng=cy");
    const welshVerifiedBanner = page.getByRole("region", { name: "Pwysig" }).filter({ hasText: "Mae eich cyfrif wedi cael ei ddilysu." });
    await expect(welshVerifiedBanner).toContainText("Mae eich cyfrif wedi cael ei ddilysu.");

    // The banner is only shown on the redirect from verification, not on a normal visit
    await page.goto("/account-home?lng=en");
    await expect(page.getByText("Your account has been verified.")).toHaveCount(0);

    // STEP 10: Test navigation to Court and Tribunal Hearings by clicking the card description,
    // which proves the whole card stays clickable
    await page.goto("/account-home");
    await clickCardBelowHeading(courtSection);
    await expect(page).toHaveURL("/search");

    // STEP 11: Test navigation to SJP Cases
    await page.goto("/account-home");
    await sjpLink.click();
    await expect(page).toHaveURL("/summary-of-publications?locationId=9");

    // STEP 12: Test navigation to Email Subscriptions
    await page.goto("/account-home");
    await emailLink.click();
    await expect(page).toHaveURL("/subscription-management");

    // STEP 13: Test keyboard accessibility: one tab stop per tile, on the heading link
    await page.goto("/account-home");
    let attempts = 0;
    while (attempts < 20) {
      await page.keyboard.press("Tab");
      const isFocused = await courtLink.evaluate((el) => document.activeElement === el);
      if (isFocused) break;
      attempts++;
    }
    await expect(courtLink).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(sjpLink).toBeFocused();
    await page.keyboard.press("Shift+Tab");

    // Navigate with Enter key
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/search");
  });
});
