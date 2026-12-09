import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import { en as webCoreEn } from "@hmcts/web-core";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(system-admin)/jurisdiction-data-list/index.njk";

const typeItems = [
  { value: "Jurisdiction", text: "Jurisdiction", checked: false },
  { value: "Sub-Jurisdiction", text: "Sub-Jurisdiction", checked: false }
];

const tableRows = [
  [{ text: "Civil" }, { text: "Jurisdiction" }, { html: '<a href="/jurisdiction-data-modify?id=1&type=Jurisdiction" class="govuk-link">Modify</a>' }]
];

const buildData = (overrides: Record<string, unknown> = {}) => ({
  ...en,
  t: en,
  tableRows,
  typeItems,
  selectedTypes: [],
  selectedTypesDisplay: [],
  typeRemoveUrls: [],
  ...overrides
});

describe("jurisdiction-data-list template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
  });

  describe("Template file", () => {
    it("should give every column header visible text", () => {
      const { $ } = render(env, TEMPLATE, buildData());

      const headers = $("thead th")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(headers).toEqual([en.nameColumn, en.typeColumn, en.actionColumn]);
      expect(headers.every((text) => text !== "")).toBe(true);
    });

    it("should render a visually hidden table caption", () => {
      const { $ } = render(env, TEMPLATE, buildData());

      const caption = $("table caption");
      expect(caption).toHaveLength(1);
      expect(caption.text().trim()).toBe(en.tableCaption);
      expect(caption.hasClass("govuk-visually-hidden")).toBe(true);
    });

    it("should exist", () => {
      expect(existsSync(path.join(__dirname, "index.njk"))).toBe(true);
    });
  });

  describe("MOJ filter", () => {
    it("should render the MOJ filter component and its layout containers", () => {
      const { $ } = render(env, TEMPLATE, buildData());

      expect($(".moj-filter[data-module='moj-filter']")).toHaveLength(1);
      expect($(".moj-filter-layout__filter")).toHaveLength(1);
      expect($(".moj-filter-layout__content")).toHaveLength(1);
      // The empty container the FilterToggleButton appends the show/hide button into —
      // this is what fixes the previous mobile dead-end where filters were unreachable.
      expect($(".moj-action-bar__filter")).toHaveLength(1);
    });

    it("should expose show/hide toggle text via data attributes so it is reachable at mobile width", () => {
      const { $ } = render(env, TEMPLATE, buildData());

      const filter = $(".moj-filter");
      expect(filter.attr("data-show-text")).toBe(en.showFilters);
      expect(filter.attr("data-hide-text")).toBe(en.hideFilters);
      expect(filter.attr("data-start-hidden")).toBe("false");
    });

    it("should render the filter heading, apply button and clear link", () => {
      const { $ } = render(env, TEMPLATE, buildData());

      expect($(".moj-filter__header h2").text()).toContain(en.filterHeading);
      const applyButton = $("button.govuk-button").filter((_, el) => $(el).text().trim() === en.applyFiltersButton);
      expect(applyButton).toHaveLength(1);
      const clearLink = $('a[href="/jurisdiction-data-list"]');
      expect(clearLink.text()).toContain(en.clearFilters);
    });

    it("should render selected filter tags as MOJ tags with accessible remove links", () => {
      const { $ } = render(
        env,
        TEMPLATE,
        buildData({
          selectedTypes: ["Jurisdiction"],
          selectedTypesDisplay: ["Jurisdiction"],
          typeRemoveUrls: ["/jurisdiction-data-list"]
        })
      );

      const tag = $(".moj-filter__tag");
      expect(tag).toHaveLength(1);
      expect(tag.text()).toContain("Jurisdiction");
      expect(tag.find(".govuk-visually-hidden").text()).toContain("Remove this filter");
    });

    it("should render a type checkbox per available type", () => {
      const { $ } = render(env, TEMPLATE, buildData());

      expect($("input[name='type']")).toHaveLength(2);
    });

    it("should render the type filter as a collapsible section expanded by default", () => {
      const { $ } = render(env, TEMPLATE, buildData());

      const toggle = $('.filter-section-toggle[aria-controls="type-section"]');
      expect(toggle).toHaveLength(1);
      expect(toggle.attr("aria-expanded")).toBe("true");
      expect(toggle.find(".filter-section-heading").text()).toContain(en.typeHeading);
      expect(toggle.find(".filter-section-icon").text()).toBe("−");
      expect($("#type-section.filter-section-content")).toHaveLength(1);
    });
  });

  describe("Results table", () => {
    it("should render the results table with column headers", () => {
      const { $ } = render(env, TEMPLATE, buildData());

      const headers = $(".govuk-table__header")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(headers).toContain(en.nameColumn);
      expect(headers).toContain(en.typeColumn);
      expect($(".govuk-table__body .govuk-table__row")).toHaveLength(1);
    });

    it("should render the no-results message when there are no rows", () => {
      const { $ } = render(env, TEMPLATE, buildData({ tableRows: [] }));

      expect($(".govuk-table")).toHaveLength(0);
      expect($("p.govuk-body").text()).toContain(en.noResultsText);
    });
  });

  describe("Filter panel order", () => {
    it("should render the filter hint first and the apply button last in the filter options", () => {
      const { $ } = render(env, TEMPLATE, buildData({ filterPanel: webCoreEn.filterPanel }));
      const options = $(".moj-filter__options").children();

      expect(options.first().attr("id")).toBe("filter-hint");
      expect(options.first().text().trim()).toBe(webCoreEn.filterPanel.hint);
      expect(options.last().is("button.govuk-button")).toBe(true);
      expect(options.last().attr("aria-describedby")).toBe("filter-hint");
      expect($(".moj-filter__options > button.govuk-button")).toHaveLength(1);
    });
  });
});
