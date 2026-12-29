import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe("delete-court-reference-data-success template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    // Set up Nunjucks with paths to templates
    env = createTestEnvironment([
      path.join(__dirname, "../../"), // pages directory
      path.join(__dirname, "../../../../../../libs/web-core/src/views") // layouts
    ]);
  });

  describe("Template file", () => {
    it("should exist", () => {
      const templatePath = path.join(__dirname, "index.njk");
      expect(existsSync(templatePath)).toBe(true);
    });
  });

  describe("English locale", () => {
    it("should have required properties", () => {
      expect(en).toHaveProperty("pageTitle");
      expect(en).toHaveProperty("bannerText");
      expect(en).toHaveProperty("nextStepsTitle");
      expect(en).toHaveProperty("removeAnotherCourtLink");
      expect(en).toHaveProperty("uploadReferenceDataLink");
      expect(en).toHaveProperty("homeLink");
    });

    it("should have correct page title", () => {
      expect(en.pageTitle).toBe("Delete successful");
    });

    it("should have correct banner text", () => {
      expect(en.bannerText).toBe("Court has been deleted");
    });

    it("should have correct next steps title", () => {
      expect(en.nextStepsTitle).toBe("What do you want to do next?");
    });

    it("should have correct link texts", () => {
      expect(en.removeAnotherCourtLink).toBe("Remove another court");
      expect(en.uploadReferenceDataLink).toBe("Upload Reference Data");
      expect(en.homeLink).toBe("Home");
    });

    it("should have all text as non-empty strings", () => {
      Object.values(en).forEach((value) => {
        expect(typeof value).toBe("string");
        expect(value.length).toBeGreaterThan(0);
      });
    });
  });

  describe("English content", () => {
    it("should render success panel with correct title and text", () => {
      const data = {
        pageTitle: en.pageTitle,
        bannerText: en.bannerText,
        nextStepsTitle: en.nextStepsTitle,
        removeAnotherCourtLink: en.removeAnotherCourtLink,
        uploadReferenceDataLink: en.uploadReferenceDataLink,
        homeLink: en.homeLink
      };

      const { $ } = render(env, "(system-admin)/delete-court-reference-data-success/index.njk", data);

      const panel = $(".govuk-panel");
      expect(panel).toHaveLength(1);
      expect($(".govuk-panel__title").text().trim()).toBe(en.pageTitle);
      expect($(".govuk-panel__body").text().trim()).toBe(en.bannerText);
    });

    it("should render next steps heading", () => {
      const data = {
        pageTitle: en.pageTitle,
        bannerText: en.bannerText,
        nextStepsTitle: en.nextStepsTitle,
        removeAnotherCourtLink: en.removeAnotherCourtLink,
        uploadReferenceDataLink: en.uploadReferenceDataLink,
        homeLink: en.homeLink
      };

      const { $ } = render(env, "(system-admin)/delete-court-reference-data-success/index.njk", data);

      expect($("h2.govuk-heading-m").text()).toBe(en.nextStepsTitle);
    });

    it("should render all three navigation links", () => {
      const data = {
        pageTitle: en.pageTitle,
        bannerText: en.bannerText,
        nextStepsTitle: en.nextStepsTitle,
        removeAnotherCourtLink: en.removeAnotherCourtLink,
        uploadReferenceDataLink: en.uploadReferenceDataLink,
        homeLink: en.homeLink
      };

      const { $ } = render(env, "(system-admin)/delete-court-reference-data-success/index.njk", data);

      const links = $(".govuk-list a");
      expect(links).toHaveLength(3);

      // Check "Remove another court" link
      const removeLink = $('a[href="/delete-court-reference-data"]');
      expect(removeLink).toHaveLength(1);
      expect(removeLink.text()).toBe(en.removeAnotherCourtLink);

      // Check "Upload Reference Data" link
      const uploadLink = $('a[href="/reference-data-upload"]');
      expect(uploadLink).toHaveLength(1);
      expect(uploadLink.text()).toBe(en.uploadReferenceDataLink);

      // Check "Home" link
      const homeLink = $('a[href="/system-admin-dashboard"]');
      expect(homeLink).toHaveLength(1);
      expect(homeLink.text()).toBe(en.homeLink);
    });
  });
});
