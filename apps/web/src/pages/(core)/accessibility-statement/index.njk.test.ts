import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import { accessibilityStatementCy as cy, accessibilityStatementEn as en } from "@hmcts/web-core";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(core)/accessibility-statement/index.njk";
const WCAG_22_URL = "https://www.w3.org/TR/WCAG22/";

describe("accessibility-statement template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
  });

  // Mirrors renderInterceptorMiddleware: the selected locale is spread to the top level and en/cy are removed
  function renderPage(content: typeof en | typeof cy, locale: "en" | "cy" = "en") {
    return render(env, TEMPLATE, { ...content, locale });
  }

  function nonComplianceItems($: ReturnType<typeof renderPage>["$"], heading: string) {
    return $("h4")
      .filter((_, el) => $(el).text().trim() === heading)
      .next("ul")
      .find("li");
  }

  describe("Template file", () => {
    it("should exist", () => {
      const templatePath = path.join(__dirname, "index.njk");
      expect(existsSync(templatePath)).toBe(true);
    });
  });

  describe("Template rendering", () => {
    it("should render the English heading and section headings", () => {
      const { $ } = renderPage(en);

      expect($("h1").text().trim()).toBe(en.title);
      const headingText = $("h2, h3, h4")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(headingText).toContain(en.sections.howAccessible.heading);
      expect(headingText).toContain(en.sections.feedback.heading);
      expect(headingText).toContain(en.sections.compliance.heading);
    });

    it("should render the accessibility feature bullet list in English", () => {
      const { $ } = renderPage(en);

      const bulletText = $("ul.govuk-list--bullet li")
        .map((_, el) => $(el).text().trim())
        .get();
      for (const feature of en.sections.intro.features) {
        expect(bulletText).toContain(feature);
      }
    });

    it("should render the English intro, feedback and compliance content", () => {
      const { $ } = renderPage(en);

      const bodyText = $("body").text();
      expect(bodyText).toContain(en.sections.intro.content);
      expect(bodyText).toContain(en.sections.intro.commitment);
      expect(bodyText).toContain(en.sections.feedback.textRelay);
      expect(bodyText).toContain(en.sections.feedback.audioLoops);
      expect(bodyText).toContain(en.sections.compliance.content);

      const subHeadingText = $("h4")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(subHeadingText).toContain(en.sections.feedback.contact.name);
      expect(bodyText).toContain(en.sections.feedback.contact.phone);
      expect(bodyText).toContain(en.sections.feedback.contact.email);
    });

    it("should render external links with their hrefs", () => {
      const { $ } = renderPage(en);

      expect($(`a[href="${en.sections.intro.abilityNetUrl}"]`).text()).toContain(en.sections.intro.abilityNetLink);
      expect($(`a[href="${en.sections.enforcement.eassUrl}"]`).text()).toContain(en.sections.enforcement.eassLinkText);
      expect($(`a[href="${WCAG_22_URL}"]`).text()).toContain(en.sections.compliance.wcagLinkText);
    });

    it("should link to WCAG 2.2 in Welsh", () => {
      const { $ } = renderPage(cy, "cy");

      expect($(`a[href="${WCAG_22_URL}"]`).text()).toContain(cy.sections.compliance.wcagLinkText);
    });

    it("should render only the flat-file non-compliance item in English", () => {
      const { $ } = renderPage(en);

      const items = nonComplianceItems($, en.sections.nonAccessible.nonCompliance.heading);
      expect(items).toHaveLength(1);
      expect(items.first().text()).toContain("1.3.1");
      expect($("body").text()).not.toContain("2.4.2");
    });

    it("should render only the flat-file non-compliance item in Welsh", () => {
      const { $ } = renderPage(cy, "cy");

      const items = nonComplianceItems($, cy.sections.nonAccessible.nonCompliance.heading);
      expect(items).toHaveLength(1);
      expect(items.first().text()).toContain("1.3.1");
      expect($("body").text()).not.toContain("2.4.2");
    });

    it("should render the latest review date in English", () => {
      const { $ } = renderPage(en);

      const bodyText = $("body").text();
      expect(bodyText).toContain("It was last reviewed on 26 February 2026.");
      expect(bodyText).not.toContain("6 March 2025");
    });

    it("should render the latest review date in Welsh", () => {
      const { $ } = renderPage(cy, "cy");

      const bodyText = $("body").text();
      expect(bodyText).toContain("Fe'i hadolygwyd ddiwethaf ar 26 Chwefror 2026.");
      expect(bodyText).not.toContain("6 Mawrth 2025");
    });

    it("should render the back to top link", () => {
      const { $ } = renderPage(en);

      expect($("a.app-back-to-top__link").text()).toContain(en.backToTop);
    });

    it("should render Welsh heading and content", () => {
      const { $ } = renderPage(cy, "cy");

      expect($("h1").text().trim()).toBe(cy.title);
      expect($("a.app-back-to-top__link").text()).toContain(cy.backToTop);
      const bulletText = $("ul.govuk-list--bullet li")
        .map((_, el) => $(el).text().trim())
        .get();
      for (const feature of cy.sections.intro.features) {
        expect(bulletText).toContain(feature);
      }
    });

    it("should render the Welsh intro, feedback and compliance content", () => {
      const { $ } = renderPage(cy, "cy");

      const bodyText = $("body").text();
      expect(bodyText).toContain(cy.sections.intro.content);
      expect(bodyText).toContain(cy.sections.intro.commitment);
      expect(bodyText).toContain(cy.sections.feedback.textRelay);
      expect(bodyText).toContain(cy.sections.feedback.audioLoops);
      expect(bodyText).toContain(cy.sections.compliance.content);

      const headingText = $("h3, h4")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(headingText).toContain(cy.sections.compliance.heading);
      expect(headingText).toContain(cy.sections.feedback.contact.name);
      expect(bodyText).toContain(cy.sections.feedback.contact.phone);
      expect(bodyText).toContain(cy.sections.feedback.contact.email);
    });
  });

  describe("Locale consistency", () => {
    it("should have same keys in English and Welsh", () => {
      expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    });

    it("should have same section keys in English and Welsh", () => {
      expect(Object.keys(en.sections).sort()).toEqual(Object.keys(cy.sections).sort());
    });

    it("should have same number of accessibility features", () => {
      expect(en.sections.intro.features).toHaveLength(cy.sections.intro.features.length);
    });

    it("should have same number of non-compliance issues", () => {
      expect(en.sections.nonAccessible.nonCompliance.issues).toHaveLength(cy.sections.nonAccessible.nonCompliance.issues.length);
    });
  });
});
