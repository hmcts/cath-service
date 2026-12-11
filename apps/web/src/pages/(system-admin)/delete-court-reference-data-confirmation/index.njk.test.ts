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

const TEMPLATE = "(system-admin)/delete-court-reference-data-confirmation/index.njk";

const buildData = (content: typeof en | typeof cy) => ({
  ...content,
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
      const data = buildData(en);

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1").text()).toContain(en.pageTitle);
    });

    it("should render the summary list with location details", () => {
      const data = buildData(en);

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
      const data = buildData(en);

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
      const data = buildData(en);

      const { $ } = render(env, TEMPLATE, data);

      assertNoErrors($);
    });
  });

  describe("Welsh content", () => {
    it("should render the Welsh page heading and headings", () => {
      const data = buildData(cy);

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1").text()).toContain(cy.pageTitle);
      const keys = $(".govuk-summary-list__key")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(keys).toContain(cy.tableHeadings.courtName);
      expect(keys).toContain(cy.tableHeadings.locationType);
      expect(keys).toContain(cy.tableHeadings.jurisdiction);
      expect(keys).toContain(cy.tableHeadings.region);
      expect($(".govuk-button").text()).toContain(cy.continueButtonText);
    });

    it("should render the Welsh radio options and legend", () => {
      const data = buildData(cy);

      const { $ } = render(env, TEMPLATE, data);

      const radioLabels = $(".govuk-radios__label")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(radioLabels).toContain(cy.radioYes);
      expect(radioLabels).toContain(cy.radioNo);
      expect($(".govuk-fieldset__legend").text()).toContain(cy.radioLegend);
    });

    it("should render Welsh error summaries for each validation message", () => {
      const messages = [cy.noRadioSelected, cy.activeSubscriptions, cy.activeArtefacts, cy.locationNotFound];

      for (const message of messages) {
        const data = { ...buildData(cy), errors: [{ text: message }] };

        const { $ } = render(env, TEMPLATE, data);

        assertErrorSummary($, [message]);
        expect($(".govuk-error-summary__title").text()).toContain(cy.errorSummaryTitle);
      }
    });
  });

  describe("Error states", () => {
    it("should render the error summary with a radio validation error", () => {
      const data = { ...buildData(en), errors: [{ text: en.noRadioSelected, href: "#confirm-delete" }] };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.noRadioSelected]);
      expect($(".govuk-error-summary__title").text()).toContain(en.errorSummaryTitle);
      expect($(".govuk-error-message").text()).toContain(en.noRadioSelected);
    });

    it("should render the error summary with a location validation error", () => {
      const data = { ...buildData(en), errors: [{ text: en.activeSubscriptions }] };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.activeSubscriptions]);
    });

    it("should render the error summary with an active artefacts error", () => {
      const data = { ...buildData(en), errors: [{ text: en.activeArtefacts }] };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.activeArtefacts]);
    });

    it("should render the error summary with a location not found error", () => {
      const data = { ...buildData(en), errors: [{ text: en.locationNotFound }] };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.locationNotFound]);
    });

    it("should render a publications deletion link with the court name appended", () => {
      const data = {
        ...buildData(en),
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
        ...buildData(en),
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
        ...buildData(en),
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

    it("should render the Welsh deletion link with the court name appended", () => {
      const data = {
        ...buildData(cy),
        errors: [{ text: cy.activeArtefacts }],
        deletionLink: { href: "/delete-court-publication-confirmation?lng=cy", text: cy.deletePublicationsLinkText }
      };

      const { $ } = render(env, TEMPLATE, data);

      const link = $(`a[href="/delete-court-publication-confirmation?lng=cy"]`);
      expect(link).toHaveLength(1);
      expect(link.text().trim()).toBe(`${cy.deletePublicationsLinkText} Test Court`);
    });

    it("should not render a deletion link when none is provided", () => {
      const data = { ...buildData(en), errors: [{ text: en.locationNotFound }] };

      const { $ } = render(env, TEMPLATE, data);

      expect($(`a[href="/delete-court-publication-confirmation"]`)).toHaveLength(0);
      expect($(`a[href="/delete-court-subscription-confirmation"]`)).toHaveLength(0);
    });
  });

  describe("Locale consistency", () => {
    it("should have same keys in English and Welsh", () => {
      expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
      expect(Object.keys(en.tableHeadings).sort()).toEqual(Object.keys(cy.tableHeadings).sort());
    });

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
        expect(cy).toHaveProperty(key);
      }
    });
  });
});
