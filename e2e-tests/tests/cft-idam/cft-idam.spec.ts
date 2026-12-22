import { expect, test } from "@playwright/test";
import { axeCheck } from "../../utils/axe-helper.js";
import { assertAuthenticated, assertNotAuthenticated, CFT_IDAM_URL_PATTERN, loginWithCftIdam, logout } from "../../utils/cft-idam-helpers.js";

const MYHMCTS_GUIDANCE_URL = "https://www.gov.uk/guidance/myhmcts-online-case-management-for-legal-professionals";

// Note: target-size and link-name rules are disabled due to pre-existing site-wide footer accessibility issues
// See: docs/tickets/VIBE-150/accessibility-findings.md

test.describe("CFT IDAM Login Flow", () => {
  test("Valid user can select HMCTS account and login via CFT IDAM", async ({ page }) => {
    await page.goto("/sign-in");

    // Select HMCTS account option
    const hmctsRadio = page.getByRole("radio", { name: /with a myhmcts account/i });
    await hmctsRadio.check();
    await expect(hmctsRadio).toBeChecked();

    // Click continue
    const continueButton = page.getByRole("button", { name: /continue/i });
    await continueButton.click();

    // Should redirect to CFT IDAM
    await expect(page).toHaveURL(/hmcts-access\.aat\.platform\.hmcts\.net|cft-login/);

    // Perform CFT IDAM login
    await loginWithCftIdam(page, process.env.CFT_VALID_TEST_ACCOUNT!, process.env.CFT_VALID_TEST_ACCOUNT_PASSWORD!);

    // Should be redirected to account-home
    await expect(page).toHaveURL(/\/account-home/);
    await assertAuthenticated(page);
  });

  test("User with rejected role (citizen) is redirected to cft-rejected-login page @nightly", async ({ page }) => {
    // Note: The "invalid" account is actually valid but has a rejected role (citizen)
    await page.goto("/sign-in");

    // Select HMCTS account
    const hmctsRadio = page.getByRole("radio", { name: /with a myhmcts account/i });
    await hmctsRadio.check();
    const continueButton = page.getByRole("button", { name: /continue/i });
    await continueButton.click();

    // Login with account that has rejected role
    await loginWithCftIdam(page, process.env.CFT_INVALID_TEST_ACCOUNT!, process.env.CFT_INVALID_TEST_ACCOUNT_PASSWORD!);

    // User should be redirected to cft-rejected-login page
    await expect(page).toHaveURL(/\/cft-rejected-login/);

    // Verify the rejection message is displayed
    await expect(page.getByText(/you have successfully signed into your myhmcts account/i)).toBeVisible();
  });

  test("Language and query parameters are preserved through CFT IDAM flow @nightly", async ({ page }) => {
    // Test 1: Language parameter is preserved through CFT IDAM redirect
    await page.goto("/sign-in?lng=cy");

    // Verify we're in Welsh mode
    const heading = page.getByRole("heading", { name: /sut hoffech chi fewngofnodi/i });
    await expect(heading).toBeVisible();

    // Select HMCTS account in Welsh
    const hmctsRadio = page.getByRole("radio", { name: /gyda chyfrif myhmcts/i });
    await hmctsRadio.check();
    const continueButton = page.getByRole("button", { name: /parhau/i });

    // CFT IDAM reads ui_locales from the authorize request and then keeps the locale in its own
    // cookie, so the page it finally lands on has no locale in the URL. Check the request CaTH sends.
    const signInAuthorize = page.waitForRequest((request) => request.url().includes("/o/authorize"));
    await continueButton.click();
    expect(new URL((await signInAuthorize).url()).searchParams.get("ui_locales")).toBe("cy");

    // Test 2: CFT login passes the language straight to CFT IDAM
    const cftLoginAuthorize = page.waitForRequest((request) => request.url().includes("/o/authorize"));
    await page.goto("/cft-login?lng=cy");
    expect(new URL((await cftLoginAuthorize).url()).searchParams.get("ui_locales")).toBe("cy");

    // Test 3: CFT rejected page displays Welsh content correctly
    await page.goto("/cft-rejected-login?lng=cy");

    // Verify language toggle shows English
    const languageToggle = page.locator(".app-phase-banner__language");
    await expect(languageToggle).toContainText("English");

    // Check for Welsh content
    await expect(page.getByText(/rydych wedi mewngofnodi’n llwyddiannus i’ch cyfrif myhmcts/i)).toBeVisible();

    // Check MyHMCTS guidance link
    const guidanceLink = page.getByRole("link", { name: /rheoli achosion ar-lein/i });
    await expect(guidanceLink).toHaveAttribute("href", MYHMCTS_GUIDANCE_URL);

    // Run accessibility checks in Welsh
    const accessibilityScanResults = await axeCheck(page).disableRules(["target-size", "link-name"]).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);
  });

  test("Authorization flow handles errors and protected resource access @nightly", async ({ page }) => {
    // Test 1: Direct access to protected resource redirects to sign-in
    await page.goto("/account-home");
    await expect(page).toHaveURL(/sign-in/);
    await assertNotAuthenticated(page);

    // Test 2: Authorization flow handles missing code parameter
    await page.goto("/cft-login/return");
    await expect(page).toHaveURL(/\/sign-in\?error=no_code/);

    // Test 3: Callback is rejected when the OAuth state does not match the session
    await page.goto("/cft-login/return?code=some-code&state=wrong-state");
    await expect(page).toHaveURL(/\/sign-in\?error=invalid_state/);
  });

  test("CFT IDAM login returns to the original destination in the chosen language", async ({ page }) => {
    // The deep link carries no lng, so Welsh after sign-in can only come from the locale cookie
    await page.goto("/?lng=cy");
    await page.goto("/subscription-management");

    await expect(page).toHaveURL(/sign-in/);

    const hmctsRadio = page.getByRole("radio", { name: /myhmcts/i });
    await hmctsRadio.check();
    await page.getByRole("button", { name: /^(continue|parhau)$/i }).click();

    await loginWithCftIdam(page, process.env.CFT_VALID_TEST_ACCOUNT!, process.env.CFT_VALID_TEST_ACCOUNT_PASSWORD!);

    await expect(page).toHaveURL(/\/subscription-management$/);
    await expect(page.getByRole("heading", { level: 1, name: "Eich tanysgrifiadau e-bost" })).toBeVisible();
  });

  test("CFT login endpoint redirects to IDAM when configured", async ({ page }) => {
    await page.goto("/cft-login");
    await page.waitForLoadState("networkidle");

    // Should redirect to CFT IDAM
    await expect(page).toHaveURL(CFT_IDAM_URL_PATTERN);
  });
});

test.describe("CFT IDAM Session Management", () => {
  // Skipped until app-cath-frontend registers post_logout_redirect_uris in hmcts/idam-access-config; re-enable then.
  test.fixme("Complete session lifecycle: login, navigation, reload, and logout @nightly", {
    annotation: { type: "issue", description: "https://hmcts.atlassian.net/browse/VIBE-737" }
  }, async ({ page }) => {
    // Test 1: Accessing protected route without session redirects to sign-in
    await page.goto("/account-home");
    await expect(page).toHaveURL(/sign-in/);
    await assertNotAuthenticated(page);

    // Test 2: Login via CFT IDAM
    await page.goto("/sign-in");
    const hmctsRadio = page.getByRole("radio", { name: /with a myhmcts account/i });
    await hmctsRadio.check();
    const continueButton = page.getByRole("button", { name: /continue/i });
    await continueButton.click();

    await loginWithCftIdam(page, process.env.CFT_VALID_TEST_ACCOUNT!, process.env.CFT_VALID_TEST_ACCOUNT_PASSWORD!);

    await expect(page).toHaveURL(/\/account-home/);
    await assertAuthenticated(page);

    // Test 3: Session persists across page navigations
    await page.goto("/");
    await assertAuthenticated(page);
    await page.goto("/account-home");
    await expect(page).toHaveURL(/\/account-home/);
    await assertAuthenticated(page);

    // Test 4: Session persists after page reload
    await page.reload();
    await assertAuthenticated(page);

    // Test 5: User can logout
    await logout(page);
    await expect(page).toHaveURL(/\/session-logged-out\?lng=en/);

    // Test 6: IDAM session has ended, so signing in again prompts for credentials
    await page.goto("/cft-login");
    await expect(page).toHaveURL(CFT_IDAM_URL_PATTERN);
    await expect(page.locator("input#username, input#email").first()).toBeVisible();
  });

  test("Multiple concurrent sessions from same user are handled correctly @nightly", async ({ browser }) => {
    const context1 = await browser.newContext();
    const page1 = await context1.newPage();
    const context2 = await browser.newContext();
    const page2 = await context2.newPage();

    // Login in first context
    await page1.goto("/sign-in");
    const hmctsRadio1 = page1.getByRole("radio", { name: /with a myhmcts account/i });
    await hmctsRadio1.check();
    const continueButton1 = page1.getByRole("button", { name: /continue/i });
    await continueButton1.click();
    await loginWithCftIdam(page1, process.env.CFT_VALID_TEST_ACCOUNT!, process.env.CFT_VALID_TEST_ACCOUNT_PASSWORD!);
    await assertAuthenticated(page1);

    // Login in second context
    await page2.goto("/sign-in");
    const hmctsRadio2 = page2.getByRole("radio", { name: /with a myhmcts account/i });
    await hmctsRadio2.check();
    const continueButton2 = page2.getByRole("button", { name: /continue/i });
    await continueButton2.click();
    await loginWithCftIdam(page2, process.env.CFT_VALID_TEST_ACCOUNT!, process.env.CFT_VALID_TEST_ACCOUNT_PASSWORD!);
    await assertAuthenticated(page2);

    // Both sessions should remain valid
    await page1.reload();
    await assertAuthenticated(page1);
    await page2.reload();
    await assertAuthenticated(page2);

    await context1.close();
    await context2.close();
  });
});

test.describe("CFT IDAM Rejected Page", () => {
  test("CFT rejected page displays correct content and is accessible @nightly", async ({ page }) => {
    // Enable when CFT_REJECTED_ROLE_ACCOUNT is available

    // Navigate to rejected page (normally after authentication)
    await page.goto("/cft-rejected-login");

    // Check message content
    await expect(page.getByText(/you have successfully signed into your myhmcts account/i)).toBeVisible();
    await expect(page.getByText(/solicitors and other legal professionals are the only users/i)).toBeVisible();
    await expect(page.getByText(/please click home to return to the public version/i)).toBeVisible();

    // Check MyHMCTS guidance link
    const guidanceLink = page.getByRole("link", { name: /myhmcts: online case management for legal professionals/i });
    await expect(guidanceLink).toBeVisible();
    await expect(guidanceLink).toHaveAttribute("href", MYHMCTS_GUIDANCE_URL);

    // Run accessibility checks
    const accessibilityScanResults = await axeCheck(page).disableRules(["target-size", "link-name"]).analyze();
    expect(accessibilityScanResults.violations).toEqual([]);
  });

  test("CFT rejected page supports keyboard navigation @nightly", async ({ page }) => {
    await page.goto("/cft-rejected-login");

    // Tab through interactive elements
    await page.keyboard.press("Tab");

    // Find and focus on the MyHMCTS guidance link
    const guidanceLink = page.getByRole("link", { name: /myhmcts: online case management for legal professionals/i });
    let focused = false;
    for (let i = 0; i < 10 && !focused; i++) {
      await page.keyboard.press("Tab");
      try {
        await expect(guidanceLink).toBeFocused({ timeout: 100 });
        focused = true;
      } catch {
        // Continue tabbing
      }
    }

    // Verify link is focused
    await expect(guidanceLink).toBeFocused();
  });
});
