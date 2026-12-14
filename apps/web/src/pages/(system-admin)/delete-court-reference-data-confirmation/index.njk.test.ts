import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(system-admin)/delete-court-reference-data-confirmation/index.njk";

const buildData = () => ({
  ...en,
  locationName: "Test Court",
  locationType: "Court",
  jurisdiction: "Civil",
  region: "London"
});

describe("delete-court-reference-data-confirmation template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
  });

  describe("Template file", () => {
    it("should exist", () => {
      const templatePath = path.join(__dirname, "index.njk");
      expect(existsSync(templatePath)).toBe(true);
    });
  });

  describe("English content", () => {
    it("should render the page heading", () => {
      const data = buildData();

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1").text()).toContain(en.pageTitle);
    });

    it("should render the summary list with location details", () => {
      const data = buildData();

      const { $ } = render(env, TEMPLATE, data);

      const keys = $(".govuk-summary-list__key")
        .map((_, el) => $(el).text().trim())
        .get();
      const values = $(".govuk-summary-list__value")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(keys).toContain(en.tableHeadings.courtName);
      expect(keys).toContain(en.tableHeadings.locationType);
      expect(keys).toContain(en.tableHeadings.jurisdiction);
      expect(keys).toContain(en.tableHeadings.region);
      expect(values).toContain("Test Court");
      expect(values).toContain("Court");
      expect(values).toContain("Civil");
      expect(values).toContain("London");
    });

    it("should render the radio options and continue button", () => {
      const data = buildData();

      const { $ } = render(env, TEMPLATE, data);

      const radioValues = $("input[name='confirmDelete']")
        .map((_, el) => $(el).attr("value"))
        .get();
      expect(radioValues).toEqual(["yes", "no"]);
      const radioLabels = $(".govuk-radios__label")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(radioLabels).toContain(en.radioYes);
      expect(radioLabels).toContain(en.radioNo);
      expect($(".govuk-fieldset__legend").text()).toContain(en.radioLegend);
      expect($(".govuk-button").text()).toContain(en.continueButtonText);
    });

    it("should not render an error summary when there are no errors", () => {
      const data = buildData();

      const { $ } = render(env, TEMPLATE, data);

      assertNoErrors($);
    });
  });

  describe("Error states", () => {
    it("should render the error summary with a radio validation error", () => {
      const data = { ...buildData(), errors: [{ text: en.noRadioSelected, href: "#confirm-delete" }] };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.noRadioSelected]);
      expect($(".govuk-error-summary__title").text()).toContain(en.errorSummaryTitle);
      expect($(".govuk-error-message").text()).toContain(en.noRadioSelected);
    });

    it("should render the error summary with a location validation error", () => {
      const data = { ...buildData(), errors: [{ text: en.activeSubscriptions }] };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.activeSubscriptions]);
    });

    it("should render the error summary with an active artefacts error", () => {
      const data = { ...buildData(), errors: [{ text: en.activeArtefacts }] };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.activeArtefacts]);
    });

    it("should render the error summary with a location not found error", () => {
      const data = { ...buildData(), errors: [{ text: en.locationNotFound }] };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.locationNotFound]);
    });

    it("should render a publications deletion link with the court name appended", () => {
      const data = {
        ...buildData(),
        errors: [{ text: en.activeArtefacts }],
        deletionLink: { href: "/delete-court-publication-confirmation", text: en.deletePublicationsLinkText }
      };

      const { $ } = render(env, TEMPLATE, data);

      const link = $(`a[href="/delete-court-publication-confirmation"]`);
      expect(link).toHaveLength(1);
      expect(link.text().trim()).toBe(`${en.deletePublicationsLinkText} Test Court`);
    });

    it("should render a subscriptions deletion link with the court name appended", () => {
      const data = {
        ...buildData(),
        errors: [{ text: en.activeSubscriptions }],
        deletionLink: { href: "/delete-court-subscription-confirmation", text: en.deleteSubscriptionsLinkText }
      };

      const { $ } = render(env, TEMPLATE, data);

      const link = $(`a[href="/delete-court-subscription-confirmation"]`);
      expect(link).toHaveLength(1);
      expect(link.text().trim()).toBe(`${en.deleteSubscriptionsLinkText} Test Court`);
    });

    it("should render the deletion link above the heading and outside the error summary", () => {
      const data = {
        ...buildData(),
        errors: [{ text: en.activeArtefacts }],
        deletionLink: { href: "/delete-court-publication-confirmation", text: en.deletePublicationsLinkText }
      };

      const { $ } = render(env, TEMPLATE, data);

      // The link is a plain body paragraph, not part of the red error summary.
      expect($(".govuk-error-summary a[href='/delete-court-publication-confirmation']")).toHaveLength(0);
      expect($("p.govuk-body > a[href='/delete-court-publication-confirmation']")).toHaveLength(1);

      // It appears before the page heading in DOM order.
      const linkParagraph = $("p.govuk-body").has("a[href='/delete-court-publication-confirmation']").get(0);
      const heading = $("h1").get(0);
      const order = $("*").toArray();
      expect(order.indexOf(linkParagraph)).toBeLessThan(order.indexOf(heading));
    });

    it("should not render a deletion link when none is provided", () => {
      const data = { ...buildData(), errors: [{ text: en.locationNotFound }] };

      const { $ } = render(env, TEMPLATE, data);

      expect($(`a[href="/delete-court-publication-confirmation"]`)).toHaveLength(0);
      expect($(`a[href="/delete-court-subscription-confirmation"]`)).toHaveLength(0);
    });
  });

  describe("Locale content", () => {
    it("should have all required keys", () => {
      const requiredKeys = [
        "pageTitle",
        "tableHeadings",
        "radioLegend",
        "radioYes",
        "radioNo",
        "continueButtonText",
        "errorSummaryTitle",
        "noRadioSelected",
        "activeSubscriptions",
        "activeArtefacts",
        "locationNotFound",
        "deletePublicationsLinkText",
        "deleteSubscriptionsLinkText"
      ];
      for (const key of requiredKeys) {
        expect(en).toHaveProperty(key);
      }
    });
  });
});
