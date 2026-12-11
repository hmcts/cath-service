import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(system-admin)/reference-data-upload-summary/index.njk";

const buildPreviewRow = (overrides: Record<string, unknown> = {}) => ({
  locationId: 1,
  locationName: "Test Court",
  welshLocationName: "Llys Prawf",
  email: "test@court.gov.uk",
  contactNo: "01234567890",
  jurisdictionNames: ["Family Court"],
  jurisdictionWelshNames: ["Llys Teulu"],
  subJurisdictionNames: ["Civil"],
  subJurisdictionWelshNames: ["Sifil"],
  regionNames: ["London"],
  regionWelshNames: ["Llundain"],
  locationReferences: [{ provenance: "MANUAL_UPLOAD", provenanceLocationId: "123", provenanceLocationType: "COURT" }],
  ...overrides
});

const buildData = (t: typeof en, overrides: Record<string, unknown> = {}) => ({
  ...t,
  previewData: [buildPreviewRow()],
  pagination: { items: [], previous: undefined, next: undefined },
  showPagination: false,
  newCount: 1,
  overwriteCount: 0,
  fileName: "locations.csv",
  hasErrors: false,
  locale: "en",
  ...overrides
});

describe("reference-data-upload-summary template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
  });

  describe("English content", () => {
    it("should render the page heading and preview title", () => {
      const data = buildData(en);

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1").text()).toContain(en.pageTitle);
      expect($("table caption").text().trim()).toBe(en.previewTitle);
    });

    it("should use the preview title as a visible table caption instead of a separate heading", () => {
      const { $ } = render(env, TEMPLATE, buildData(en));

      const caption = $("table caption");
      expect(caption).toHaveLength(1);
      expect(caption.hasClass("govuk-table__caption--l")).toBe(true);
      expect(caption.hasClass("govuk-visually-hidden")).toBe(false);
      expect($("h2.govuk-heading-l")).toHaveLength(0);
    });

    it("should wrap the preview table in a focusable, labelled scroll region", () => {
      const { $ } = render(env, TEMPLATE, buildData(en));

      const region = $(".app-table-scroll");
      expect(region).toHaveLength(1);
      expect(region.attr("tabindex")).toBe("0");
      expect(region.attr("role")).toBe("region");
      expect(region.attr("aria-label")).toBe(en.previewTitle);
      expect(region.children("table")).toHaveLength(1);
    });

    it("should render the file name summary row with a change link", () => {
      const data = buildData(en);

      const { $ } = render(env, TEMPLATE, data);

      expect($(".govuk-summary-list").text()).toContain("locations.csv");
      const changeLink = $('a[href="/reference-data-upload"]');
      expect(changeLink.text()).toContain(en.changeLink);
    });

    it("should render the table headers and the preview row data", () => {
      const data = buildData(en);

      const { $ } = render(env, TEMPLATE, data);

      const headers = $("thead .govuk-table__header")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(headers).toContain(en.locationIdHeader);
      expect(headers).toContain(en.provenanceLocationTypeHeader);

      const bodyText = $("tbody").text();
      expect(bodyText).toContain("Test Court");
      expect(bodyText).toContain("Family Court");
      expect(bodyText).toContain("MANUAL_UPLOAD");
    });

    it("should render the confirm button and no error summary when hasErrors is false", () => {
      const data = buildData(en);

      const { $ } = render(env, TEMPLATE, data);

      assertNoErrors($);
      expect($("form[method='post'] button").text()).toContain(en.confirmButtonText);
    });

    it("should render the error summary and hide the confirm button when hasErrors is true", () => {
      const data = buildData(en, {
        hasErrors: true,
        errors: [{ text: "Invalid location ID", href: "#file" }]
      });

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, ["Invalid location ID"]);
      expect($(".govuk-error-summary__title").text()).toContain(en.errorSummaryTitle);
      expect($("form[method='post']")).toHaveLength(0);
    });
  });

  describe("upload outcome", () => {
    const COLUMN = { locationId: 0, locationName: 1, outcome: 2 };

    it("should render the outcome column header after the location name with a column scope", () => {
      const { $ } = render(env, TEMPLATE, buildData(en));

      const headers = $("thead th");
      expect($(headers[COLUMN.outcome]).text().trim()).toBe(en.outcomeHeader);
      expect($(headers[COLUMN.outcome]).attr("scope")).toBe("col");
      expect($("table caption")).toHaveLength(1);
    });

    it("should render a new court tag and an overwrite tag naming the current court", () => {
      const data = buildData(en, {
        previewData: [
          buildPreviewRow({
            locationId: 16,
            locationName: "Asylum Support Tribunal",
            existingName: "Birmingham Civil and Family Justice Centre",
            isOverwrite: true
          }),
          buildPreviewRow({ locationId: 390, locationName: "Newport Court" })
        ],
        newCount: 1,
        overwriteCount: 1
      });

      const { $ } = render(env, TEMPLATE, data);

      const rows = $("tbody tr");
      const overwriteCells = $(rows[0]).find("td");
      expect($(overwriteCells[COLUMN.locationName]).text().trim()).toBe("Asylum Support Tribunal");
      const overwriteTag = $(overwriteCells[COLUMN.outcome]).find(".govuk-tag");
      expect(overwriteTag.text().trim()).toBe("Overwrites Birmingham Civil and Family Justice Centre");
      expect(overwriteTag.hasClass("govuk-tag--yellow")).toBe(true);

      const newTag = $($(rows[1]).find("td")[COLUMN.outcome]).find(".govuk-tag");
      expect(newTag.text().trim()).toBe(en.newCourtTag);
      expect(newTag.hasClass("govuk-tag--green")).toBe(true);
    });

    it("should render plural totals", () => {
      const { $ } = render(env, TEMPLATE, buildData(en, { newCount: 2, overwriteCount: 3 }));

      expect($("#new-count").text().trim()).toBe("2 new courts");
      expect($("#overwrite-count").text().trim()).toBe("3 existing courts will be overwritten");
    });

    it("should render singular totals when each count is 1", () => {
      const { $ } = render(env, TEMPLATE, buildData(en, { newCount: 1, overwriteCount: 1 }));

      expect($("#new-count").text().trim()).toBe("1 new court");
      expect($("#overwrite-count").text().trim()).toBe("1 existing court will be overwritten");
    });

    it("should render no overwrite count when the file only adds courts", () => {
      const { $ } = render(env, TEMPLATE, buildData(en, { newCount: 2, overwriteCount: 0 }));

      expect($("#new-count")).toHaveLength(1);
      expect($("#overwrite-count")).toHaveLength(0);
    });

    it("should render no new count when the file only overwrites courts", () => {
      const { $ } = render(env, TEMPLATE, buildData(en, { newCount: 0, overwriteCount: 2 }));

      expect($("#new-count")).toHaveLength(0);
      expect($("#overwrite-count")).toHaveLength(1);
    });

    it("should render neither count when the file has no rows", () => {
      const { $ } = render(env, TEMPLATE, buildData(en, { previewData: [], newCount: 0, overwriteCount: 0 }));

      expect($("#new-count")).toHaveLength(0);
      expect($("#overwrite-count")).toHaveLength(0);
    });
  });

  describe("escaped error html", () => {
    it("should show markup from an escaped region name as text, keeping the link", () => {
      const data = buildData(en, {
        hasErrors: true,
        errors: [
          {
            text: 'Region "<b>North</b>" not found in reference data (rows: 1)',
            html: 'Region "&lt;b&gt;North&lt;/b&gt;" not found in reference data (rows: 1). <a href="/region-data-create" class="govuk-link">Click here to add the region</a>',
            href: "#file"
          }
        ]
      });

      const { $ } = render(env, TEMPLATE, data);

      const errorItem = $(".govuk-error-summary__list li");
      expect(errorItem.find("b")).toHaveLength(0);
      expect(errorItem.text()).toContain('Region "<b>North</b>"');
      expect(errorItem.find('a[href="/region-data-create"]')).toHaveLength(1);
    });
  });

  describe("Welsh content", () => {
    it("should have the same keys in the Welsh and English content", () => {
      expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
    });

    it("should render the Welsh page heading", () => {
      const data = buildData(cy, { locale: "cy" });

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1").text()).toContain(cy.pageTitle);
      expect($("table caption").text().trim()).toBe(cy.previewTitle);
    });
  });
});
