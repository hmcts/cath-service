import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Note: target-size and link-name rules are disabled due to pre-existing site-wide footer accessibility issues
// These issues affect ALL pages and should be addressed in a separate ticket

test.describe("Create Media Account", () => {
  test("should navigate to create media account from sign-in page", async ({ page }) => {
    await page.goto("/sign-in");

    const createAccountLink = page.getByRole("link", { name: /create/i });
    await expect(createAccountLink).toBeVisible();
    await expect(createAccountLink).toHaveAttribute("href", "/create-media-account");

    await createAccountLink.click();
    await expect(page).toHaveURL("/create-media-account");
  });

  test("should display form with all required fields", async ({ page }) => {
    await page.goto("/create-media-account");

    await expect(page.getByRole("heading", { level: 1 })).toContainText("Create a Court and tribunal hearings account");

    await expect(page.locator("#fullName")).toBeVisible();
    await expect(page.locator("#email")).toBeVisible();
    await expect(page.locator("#employer")).toBeVisible();
    await expect(page.locator("#idProof")).toBeVisible();
    await expect(page.locator('input[name="termsAccepted"]')).toBeVisible();

    await expect(page.getByRole("button", { name: /continue/i })).toBeVisible();
  });

  test("should show error summary when submitting empty form @nightly", async ({ page }) => {
    await page.goto("/create-media-account");

    await page.getByRole("button", { name: /continue/i }).click();

    await expect(page.locator(".govuk-error-summary")).toBeVisible();
    await expect(page.locator(".govuk-error-summary__title")).toContainText("There is a problem");

    const errorLinks = page.locator(".govuk-error-summary__list a");
    await expect(errorLinks).toHaveCount(5);
  });

  test("should show error for invalid email @nightly", async ({ page }) => {
    await page.goto("/create-media-account");

    await page.fill("#fullName", "John Smith");
    await page.fill("#email", "notanemail");
    await page.fill("#employer", "BBC News");

    await page.getByRole("button", { name: /continue/i }).click();

    await expect(page.locator(".govuk-error-summary")).toBeVisible();
    await expect(page.locator("#email-error")).toContainText("Enter an email address in the correct format, like name@example.com");
  });

  test("should show error for invalid file type @nightly", async ({ page }) => {
    await page.goto("/create-media-account");

    await page.fill("#fullName", "John Smith");
    await page.fill("#email", "john@example.com");
    await page.fill("#employer", "BBC News");

    const fileInput = page.locator("#idProof");
    await fileInput.setInputFiles({
      name: "document.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("This is a text file")
    });

    await page.check('input[name="termsAccepted"]');
    await page.getByRole("button", { name: /continue/i }).click();

    await expect(page.locator(".govuk-error-summary")).toBeVisible();
    await expect(page.locator("#idProof-error")).toContainText("ID evidence must be a JPG, PDF or PNG");
  });

  test("should show error for file larger than 2MB @nightly", async ({ page }) => {
    await page.goto("/create-media-account");

    await page.fill("#fullName", "John Smith");
    await page.fill("#email", "john@example.com");
    await page.fill("#employer", "BBC News");

    const fileInput = page.locator("#idProof");
    const largeBuffer = Buffer.alloc(3 * 1024 * 1024);
    await fileInput.setInputFiles({
      name: "large-file.jpg",
      mimeType: "image/jpeg",
      buffer: largeBuffer
    });

    await page.check('input[name="termsAccepted"]');
    await page.getByRole("button", { name: /continue/i }).click();

    await expect(page.locator(".govuk-error-summary")).toBeVisible();
    await expect(page.locator("#idProof-error")).toContainText("ID evidence needs to be less than 2Mbs");
  });

  test("should show error when terms not accepted @nightly", async ({ page }) => {
    await page.goto("/create-media-account");

    await page.fill("#fullName", "John Smith");
    await page.fill("#email", "john@example.com");
    await page.fill("#employer", "BBC News");

    const fileInput = page.locator("#idProof");
    await fileInput.setInputFiles({
      name: "press-card.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("fake image data")
    });

    await page.getByRole("button", { name: /continue/i }).click();

    await expect(page.locator(".govuk-error-summary")).toBeVisible();
    await expect(page.locator("#termsAccepted-error")).toContainText(
      "There is a problem - You must check the box to confirm you agree to the terms and conditions"
    );
  });

  test("should complete successful submission", async ({ page }) => {
    await page.goto("/create-media-account");

    // Terms and conditions section, including the annual verification requirement, is shown before the checkbox
    await expect(page.getByRole("heading", { name: "Terms and conditions" })).toBeVisible();
    await expect(page.getByText("As part of our annual verification process")).toBeVisible();

    await page.fill("#fullName", "Jane Doe");
    await page.fill("#email", "jane.doe@example.com");
    await page.fill("#employer", "The Guardian");

    const fileInput = page.locator("#idProof");
    await fileInput.setInputFiles({
      name: "press-card.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("fake image data")
    });

    // Submit without accepting the terms to get an error, then fix it
    await page.getByRole("button", { name: /continue/i }).click();
    const errorSummary = page.locator(".govuk-error-summary");
    await expect(errorSummary).toBeVisible();
    await expect(page.locator("#termsAccepted-error")).toBeVisible();

    await fileInput.setInputFiles({
      name: "press-card.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("fake image data")
    });
    await page.check('input[name="termsAccepted"]');
    await page.getByRole("button", { name: /continue/i }).click();

    await page.waitForURL(/\/account-request-submitted/);

    await expect(page.locator(".govuk-panel__title")).toContainText("Details submitted");
    await expect(page.getByRole("heading", { name: "What happens next" })).toBeVisible();
    await expect(page.locator("main .govuk-body").first()).toContainText("HMCTS will review your details");

    // Press back: the fixed error must not reappear, and the answers entered are still shown
    await page.goBack();
    await expect(page).toHaveURL(/\/create-media-account/);
    await expect(errorSummary).toBeHidden();
    await expect(page.locator("#termsAccepted-error")).toBeHidden();
    await expect(page.locator("#fullName")).toHaveValue("Jane Doe");
    await expect(page.locator("#email")).toHaveValue("jane.doe@example.com");
    await expect(page.locator("#employer")).toHaveValue("The Guardian");
  });

  test("should verify database record created after successful submission @nightly", async ({ page }) => {
    const { getTestMediaApplicationByEmail, deleteTestMediaApplication, checkTestMediaApplicationProofOfId, deleteTestMediaApplicationProofOfId } =
      await import("../utils/test-support-api.js");

    await page.goto("/create-media-account");

    const testEmail = `test-${Date.now()}@example.com`;

    await page.fill("#fullName", "Database Test User");
    await page.fill("#email", testEmail);
    await page.fill("#employer", "Test Organization");

    const fileInput = page.locator("#idProof");
    await fileInput.setInputFiles({
      name: "test-id.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\nTest ID card")
    });

    await page.check('input[name="termsAccepted"]');
    await page.getByRole("button", { name: /continue/i }).click();

    await page.waitForURL(/\/account-request-submitted/);

    const application = (await getTestMediaApplicationByEmail(testEmail.toLowerCase())) as {
      id: string;
      name: string;
      email: string;
      employer: string;
      status: string;
    } | null;

    expect(application).not.toBeNull();
    expect(application?.name).toBe("Database Test User");
    expect(application?.email).toBe(testEmail.toLowerCase());
    expect(application?.employer).toBe("Test Organization");
    expect(application?.status).toBe("PENDING");

    if (application) {
      const proofOfId = await checkTestMediaApplicationProofOfId(application.id);
      expect(proofOfId.exists).toBe(true);
      expect(proofOfId.sizeBytes).toBeGreaterThan(0);

      await deleteTestMediaApplicationProofOfId(application.id);
      await deleteTestMediaApplication(application.id);
    }
  });

  test("should clear form values on browser refresh @nightly", async ({ page }) => {
    await page.goto("/create-media-account");

    await page.fill("#fullName", "John Smith");
    await page.fill("#email", "notanemail");

    await page.getByRole("button", { name: /continue/i }).click();

    await expect(page.locator(".govuk-error-summary")).toBeVisible();

    await page.reload();

    await expect(page.locator("#fullName")).toHaveValue("");
    await expect(page.locator("#email")).toHaveValue("");
    await expect(page.locator("#employer")).toHaveValue("");
  });

  test("should support Welsh language @nightly", async ({ page }) => {
    await page.goto("/create-media-account?lng=cy");

    await expect(page.getByRole("heading", { level: 1 })).toContainText("Creu cyfrif gwrandawiadau Llys a Thribiwnlys");

    await expect(page.getByRole("heading", { name: "Telerau ac Amodau" })).toBeVisible();
    await expect(page.getByText("Fel rhan o'n proses ddilysu flynyddol")).toBeVisible();

    await expect(page.getByRole("button", { name: /parhau/i })).toBeVisible();
  });

  test("should have back to top link", async ({ page }) => {
    await page.goto("/create-media-account");

    const backToTopLink = page.getByRole("link", { name: /back to top/i });
    await expect(backToTopLink).toBeVisible();
    await expect(backToTopLink).toHaveAttribute("href", "#main-content");
  });

  test("should pass accessibility checks", async ({ page }) => {
    await page.goto("/create-media-account");

    const accessibilityScanResults = await new AxeBuilder({ page }).disableRules(["target-size", "link-name", "region"]).analyze();

    expect(accessibilityScanResults.violations).toEqual([]);
  });

  test("should pass accessibility checks on confirmation page", async ({ page }) => {
    await page.goto("/create-media-account");

    await page.fill("#fullName", "Jane Doe");
    await page.fill("#email", "jane.doe@example.com");
    await page.fill("#employer", "The Guardian");

    const fileInput = page.locator("#idProof");
    await fileInput.setInputFiles({
      name: "press-card.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("fake image data")
    });

    await page.check('input[name="termsAccepted"]');
    await page.getByRole("button", { name: /continue/i }).click();

    await page.waitForURL(/\/account-request-submitted/);

    const accessibilityScanResults = await new AxeBuilder({ page }).disableRules(["target-size", "link-name", "region"]).analyze();

    expect(accessibilityScanResults.violations).toEqual([]);
  });
});
