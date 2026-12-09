import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(public)/search/index.njk";

describe("search template", () => {
  describe("Template file", () => {
    it("should exist", () => {
      const templatePath = path.join(__dirname, "index.njk");
      expect(existsSync(templatePath)).toBe(true);
    });
  });

  describe("Template rendering", () => {
    let env: nunjucks.Environment;

    beforeEach(() => {
      env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
    });

    it("should render the English page heading, hint, button and A-Z link", () => {
      const data = { ...en, locale: "en" };

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1").text()).toContain(en.title);
      expect($(".govuk-hint").text()).toContain(en.searchHint);
      expect($(".govuk-button").text()).toContain(en.continueButton);
      const azLink = $('a[href="/courts-tribunals-list"]');
      expect(azLink.text()).toContain(en.azListLink);
      assertNoErrors($);
    });

    it("should render the search input with autocomplete data attributes", () => {
      const data = { ...en, locale: "en" };

      const { $ } = render(env, TEMPLATE, data);

      const input = $("#location");
      expect(input).toHaveLength(1);
      expect(input.attr("name")).toBe("locationId");
      expect(input.attr("data-autocomplete")).toBe("true");
      expect(input.attr("data-locale")).toBe("en");
      expect(input.attr("data-no-results-message")).toBe(en.noResultsFound);
    });

    it("should render the Welsh page heading and content", () => {
      const data = { ...cy, locale: "cy" };

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1").text()).toContain(cy.title);
      expect($(".govuk-hint").text()).toContain(cy.searchHint);
      expect($(".govuk-button").text()).toContain(cy.continueButton);
      expect($('a[href="/courts-tribunals-list"]').text()).toContain(cy.azListLink);
    });

    it("should prefill the input with the preselected location name in English", () => {
      const preselectedLocation = { id: 123, name: "Oxford Combined Court Centre", welshName: "Canolfan Llys Rhydychen" };
      const data = { ...en, locale: "en", preselectedLocation };

      const { $ } = render(env, TEMPLATE, data);

      const input = $("#location");
      expect(input.attr("value")).toBe("Oxford Combined Court Centre");
      expect(input.attr("data-location-id")).toBe("123");
    });

    it("should prefill the input with the preselected Welsh location name in Welsh", () => {
      const preselectedLocation = { id: 123, name: "Oxford Combined Court Centre", welshName: "Canolfan Llys Rhydychen" };
      const data = { ...cy, locale: "cy", preselectedLocation };

      const { $ } = render(env, TEMPLATE, data);

      expect($("#location").attr("value")).toBe("Canolfan Llys Rhydychen");
    });

    it("should render the error summary when errors are present", () => {
      const errors = [{ text: en.errorMessage, href: "#location" }];
      const data = { ...en, locale: "en", errors };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.errorMessage]);
      expect($(".govuk-error-summary__title").text()).toContain(en.errorSummaryTitle);
    });

    it("should render the Welsh error summary title and message when errors are present", () => {
      const errors = [{ text: cy.errorMessage, href: "#location" }];
      const data = { ...cy, locale: "cy", errors };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [cy.errorMessage]);
      expect($(".govuk-error-summary__title").text()).toContain(cy.errorSummaryTitle);
    });

    it("should render the inline error message matching the summary when errors are present", () => {
      const errors = [{ text: en.errorMessage, href: "#location" }];
      const data = { ...en, locale: "en", errors };

      const { $ } = render(env, TEMPLATE, data);

      expect($("#location-error").text()).toContain(en.errorMessage);
      expect($("#location").attr("aria-describedby")).toContain("location-error");
    });

    it("should render the inline error message above the hint", () => {
      const errors = [{ text: en.errorMessage, href: "#location" }];
      const data = { ...en, locale: "en", errors };

      const { $ } = render(env, TEMPLATE, data);

      const formGroupChildIds = $(".govuk-form-group")
        .children()
        .map((_, el) => $(el).attr("id"))
        .get();
      expect(formGroupChildIds.indexOf("location-error")).toBeLessThan(formGroupChildIds.indexOf("location-hint"));
    });

    it("should replace the history entry inline so Back does not resubmit an error page", () => {
      const { $ } = render(env, TEMPLATE, { ...en, locale: "en", cspNonce: "test-nonce" });

      const historyScript = $("script").filter((_, el) => $(el).html()?.includes("history.replaceState") ?? false);
      expect(historyScript).toHaveLength(1);
      expect(historyScript.attr("nonce")).toBe("test-nonce");
    });

    it("should not render an inline error message when there are no errors", () => {
      const { $ } = render(env, TEMPLATE, { ...en, locale: "en" });

      expect($("#location-error")).toHaveLength(0);
    });

    it("should render the English no-results guidance when noResultsError is true", () => {
      const errors = [{ text: en.errorMessage, href: "#location" }];

      const { $ } = render(env, TEMPLATE, { ...en, locale: "en", errors, noResultsError: true });

      const block = $("#no-results");
      expect(block).toHaveLength(1);
      expect(block.find("h2.govuk-heading-s").text().trim()).toBe(en.noResultsHeader);
      expect(block.find("p.govuk-body").text().trim()).toBe(en.noResultsText);
      const items = block.find("ul.govuk-list.govuk-list--bullet > li");
      expect(items).toHaveLength(2);
      expect(items.eq(0).text().trim()).toBe(en.noResultsSpellingText);
      const link = items.eq(1).find("a.govuk-link");
      expect(link).toHaveLength(1);
      expect(link.text().trim()).toBe(en.noResultsAzLinkText);
      expect(link.attr("href")).toBe("/courts-tribunals-list");
    });

    it.each([
      ["no errors are present", {}],
      ["errors are present without the flag", { errors: [{ text: en.errorMessage, href: "#location" }] }]
    ])("should not render the no-results guidance when %s", (_, extra) => {
      const { $ } = render(env, TEMPLATE, { ...en, locale: "en", ...extra });

      expect($("#no-results")).toHaveLength(0);
    });

    it("should render the Welsh no-results guidance when the cy locale is used", () => {
      const errors = [{ text: cy.errorMessage, href: "#location" }];

      const { $ } = render(env, TEMPLATE, { ...cy, locale: "cy", errors, noResultsError: true });

      const block = $("#no-results");
      expect(block.find("h2").text().trim()).toBe(cy.noResultsHeader);
      expect(block.find("p").text().trim()).toBe(cy.noResultsText);
      expect(block.find("li").eq(0).text().trim()).toBe(cy.noResultsSpellingText);
      const link = block.find("li").eq(1).find("a");
      expect(link.text().trim()).toBe(cy.noResultsAzLinkText);
      expect(link.attr("href")).toBe("/courts-tribunals-list");
    });

    it("should render the no-results guidance after the A-Z link paragraph", () => {
      const { $ } = render(env, TEMPLATE, { ...en, locale: "en", noResultsError: true });

      const preceding = $("#no-results").prevAll("p");
      expect(preceding.find('a[href="/courts-tribunals-list"]').text()).toContain(en.azListLink);
      expect($("#no-results").nextAll("p")).toHaveLength(0);
    });
  });

  describe("Locale consistency", () => {
    it("should have same keys in English and Welsh", () => {
      expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    });

    it("should have all required keys", () => {
      const requiredKeys = [
        "title",
        "errorSummaryTitle",
        "errorMessage",
        "continueButton",
        "azListLink",
        "noResultsHeader",
        "noResultsText",
        "noResultsSpellingText",
        "noResultsAzLinkText"
      ];

      requiredKeys.forEach((key) => {
        expect(en).toHaveProperty(key);
        expect(cy).toHaveProperty(key);
      });
    });
  });
});
