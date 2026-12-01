import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(system-admin)/blob-view-publication/index.njk";

const formatDateTime = (value: string) => `formatted:${value}`;

const mockMetadata = {
  artefactId: "abc-123",
  locationId: "42",
  locationName: "Test Court",
  publicationType: "LIST",
  listType: "Civil Daily Cause List",
  provenance: "MANUAL_UPLOAD",
  language: "ENGLISH",
  sensitivity: "PUBLIC",
  contentDate: "2024-01-01T00:00:00Z",
  displayFrom: "2024-01-02T00:00:00Z",
  displayTo: "2024-01-03T00:00:00Z"
};

describe("blob-view-publication template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
  });

  describe("English content", () => {
    it("should render the heading, metadata table, resubmit button and template link", () => {
      const data = {
        ...en,
        metadata: mockMetadata,
        jsonContent: "{\n  &quot;case&quot;: &quot;1&quot;\n}",
        renderedTemplateUrl: "https://example.com/rendered.html",
        formatDateTime,
        locale: "en"
      };

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1").text()).toContain(en.header);
      expect($("h2").text()).toContain(en.metadataHeading);
      expect($("button").text()).toContain(en.resubmitButton);

      const summaryListText = $(".govuk-summary-list").text();
      expect(summaryListText).toContain(en.metadataArtefactId);
      expect(summaryListText).toContain(mockMetadata.artefactId);
      expect(summaryListText).toContain(en.metadataLocationName);
      expect(summaryListText).toContain(mockMetadata.locationName);
      expect(summaryListText).toContain(`formatted:${mockMetadata.contentDate}`);

      expect($('a[href="https://example.com/rendered.html"]').text()).toContain(en.jsonFileLinkToTemplate);
      expect($(".govuk-details__summary-text").text()).toContain(en.jsonFileAccordionTitle);

      assertNoErrors($);
    });

    it("should omit the template link and JSON details when they are not provided", () => {
      const data = {
        ...en,
        metadata: mockMetadata,
        jsonContent: null,
        renderedTemplateUrl: null,
        formatDateTime,
        locale: "en"
      };

      const { $ } = render(env, TEMPLATE, data);

      expect($(`a:contains("${en.jsonFileLinkToTemplate}")`)).toHaveLength(0);
      expect($(".govuk-details")).toHaveLength(0);
      assertNoErrors($);
    });

    it("should render the raw JSON download link for a JSON publication", () => {
      const data = {
        ...en,
        metadata: mockMetadata,
        isFlatFile: false,
        downloadUrl: "/blob-view-publication-download?artefactId=abc-123",
        downloadJsonText: en.downloadJson("1.00KB"),
        formatDateTime,
        locale: "en"
      };

      const { $ } = render(env, TEMPLATE, data);

      const link = $('a[href="/blob-view-publication-download?artefactId=abc-123"]');
      expect(link).toHaveLength(1);
      expect(link.text().trim()).toBe("Download raw JSON payload (1.00KB)");
    });

    it("should render the file link and no JSON content for a flat file publication", () => {
      const data = {
        ...en,
        header: en.flatFileHeader,
        metadata: mockMetadata,
        isFlatFile: true,
        flatFileUrl: "/files/abc-123.pdf",
        jsonContent: "ignored",
        renderedTemplateUrl: "https://example.com/rendered.html",
        downloadJsonText: "ignored",
        formatDateTime,
        locale: "en"
      };

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1").text().trim()).toBe(en.flatFileHeader);
      expect($('a[href="/files/abc-123.pdf"]').text().trim()).toBe(en.flatFileLinkToFile);
      expect($('a[href="https://example.com/rendered.html"]')).toHaveLength(0);
      expect($(".govuk-details")).toHaveLength(0);
      expect($("form[method='post'] button").text()).toContain(en.resubmitButton);
    });

    it("should have matching English and Welsh content keys", () => {
      expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    });

    it("should render an error summary and hide the metadata when an error is present", () => {
      const data = { ...en, error: en.publicationError, locale: "en" };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.publicationError]);
      expect($(".govuk-summary-list")).toHaveLength(0);
      expect($("button")).toHaveLength(0);
    });
  });

  describe("Welsh content", () => {
    it("should render Welsh headings and metadata labels", () => {
      const data = {
        ...cy,
        metadata: mockMetadata,
        jsonContent: null,
        renderedTemplateUrl: null,
        formatDateTime,
        locale: "cy"
      };

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1").text()).toContain(cy.header);
      expect($("h2").text()).toContain(cy.metadataHeading);
      expect($(".govuk-summary-list").text()).toContain(cy.metadataArtefactId);
      assertNoErrors($);
    });
  });
});
