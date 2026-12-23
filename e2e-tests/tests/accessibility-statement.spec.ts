import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { axeCheck } from "../utils/axe-helper.js";

const WCAG_22_URL = "https://www.w3.org/TR/WCAG22/";

test.describe("Accessibility statement", () => {
  test("user can read the accessibility statement in English and Welsh", async ({ page }) => {
    await page.goto("/");
    await page.locator(".govuk-footer").getByRole("link", { name: "Accessibility statement", exact: true }).click();
    await expect(page).toHaveURL(/\/accessibility-statement/);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accessibility statement");
    await expect(page.getByText("It was last reviewed on 26 February 2026.")).toBeVisible();
    await expect(page.getByText("2.4.2")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Web Content Accessibility Guidelines version 2\.2/ })).toHaveAttribute("href", WCAG_22_URL);
    await expectNoAxeViolations(page);

    await page.getByRole("link", { name: "Cymraeg", exact: true }).click();
    await expect(page).toHaveURL(/lng=cy/);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Datganiad hygyrchedd");
    await expect(page.getByText("Fe'i hadolygwyd ddiwethaf ar 26 Chwefror 2026.")).toBeVisible();
    await expect(page.getByText("2.4.2")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Chanllawiau Hygyrchedd Cynnwys Gwe fersiwn 2\.2/ })).toHaveAttribute("href", WCAG_22_URL);
    await expectNoAxeViolations(page);
  });
});

async function expectNoAxeViolations(page: Page) {
  const wcagResults = await axeCheck(page).analyze();
  expect(wcagResults.violations).toEqual([]);

  // empty-heading is a best-practice rule, so the WCAG-tagged axeCheck does not run it
  const headingResults = await new AxeBuilder({ page }).withRules(["empty-heading", "page-has-heading-one"]).analyze();
  expect(headingResults.violations).toEqual([]);
}
