import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import { cy as webCoreCy, en as webCoreEn } from "@hmcts/web-core";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(system-admin)/user-management/index.njk";

const userRows = [
  [
    { text: "user@example.com" },
    { text: en.roleVerified },
    { text: en.provenanceCftIdam },
    { html: '<a href="/manage-user?id=user-1" class="govuk-link">Manage</a>' }
  ]
];

const baseData = {
  ...en,
  userRows,
  totalCount: 1,
  currentPage: 1,
  totalPages: 1,
  paginationItems: [{ number: 1, current: true, href: "/user-management?page=1" }],
  paginationPrevious: undefined,
  paginationNext: undefined,
  filters: {},
  selectedFilterGroups: [],
  hasFilters: false,
  errors: undefined,
  lng: ""
};

describe("user-management template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([
      path.join(__dirname, "../../"), // apps/web/src/pages/
      path.join(__dirname, "../../../../../../libs/web-core/src/views") // layouts and components
    ]);
  });

  describe("English content", () => {
    it("should give every column header visible text", () => {
      const { $ } = render(env, TEMPLATE, { ...baseData });

      const headers = $("thead th")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(headers).toEqual([en.tableHeadEmail, en.tableHeadRole, en.tableHeadProvenance, en.tableHeadManage]);
      expect(headers.every((text) => text !== "")).toBe(true);
    });

    it("should render a visually hidden table caption", () => {
      const { $ } = render(env, TEMPLATE, { ...baseData });

      const caption = $("table caption");
      expect(caption).toHaveLength(1);
      expect(caption.text().trim()).toBe(en.tableCaption);
      expect(caption.hasClass("govuk-visually-hidden")).toBe(true);
    });

    it("should render the page heading", () => {
      const data = { ...baseData };

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1.govuk-heading-xl").text().trim()).toBe(en.pageTitle);
    });

    it("should render the filter form inputs and apply button", () => {
      const data = { ...baseData };

      const { $ } = render(env, TEMPLATE, data);

      expect($("form").attr("method")).toBe("post");
      expect($("input#email")).toHaveLength(1);
      expect($("input#userId")).toHaveLength(1);
      expect($("input#userProvenanceId")).toHaveLength(1);
      expect($("input[name='roles']")).toHaveLength(4);
      expect($("input[name='provenances']")).toHaveLength(4);
      expect($("button.govuk-button").text().trim()).toBe(en.applyFiltersButton);
    });

    it("should render the MOJ filter component and layout containers", () => {
      const data = { ...baseData };

      const { $ } = render(env, TEMPLATE, data);

      expect($(".moj-filter[data-module='moj-filter']")).toHaveLength(1);
      expect($(".moj-filter-layout__filter")).toHaveLength(1);
      expect($(".moj-filter-layout__content")).toHaveLength(1);
      expect($(".moj-action-bar__filter")).toHaveLength(1);
      expect($(".moj-filter").attr("data-show-text")).toBe(en.showFilters);
      expect($(".moj-filter").attr("data-hide-text")).toBe(en.hideFilters);
    });

    it("should render the results count and table with a user row", () => {
      const data = { ...baseData };

      const { $ } = render(env, TEMPLATE, data);

      expect($("p.govuk-body").first().text().trim()).toBe(en.resultsCount(1));
      const headers = $(".govuk-table__header")
        .map((_, el) => $(el).text().trim())
        .get();
      expect(headers).toContain(en.tableHeadEmail);
      expect(headers).toContain(en.tableHeadRole);
      expect(headers).toContain(en.tableHeadProvenance);
      expect($(".govuk-table__body .govuk-table__row")).toHaveLength(1);
      const manageLink = $('.govuk-table__body a[href="/manage-user?id=user-1"]');
      expect(manageLink).toHaveLength(1);
      expect(manageLink.text().trim()).toBe(en.manageLink);
    });

    it("should render selected filter tags and clear filters link when filters are applied", () => {
      const data = {
        ...baseData,
        filters: { email: "user@example.com" },
        hasFilters: true,
        selectedFilterGroups: [
          {
            heading: en.emailLabel,
            tags: [{ label: "user@example.com", removeUrl: "/user-management/remove-filter?filter=email" }]
          }
        ]
      };

      const { $ } = render(env, TEMPLATE, data);

      expect($(".moj-filter__selected h2").text()).toContain(en.selectedFiltersHeading);
      const removeLink = $('a.moj-filter__tag[href="/user-management/remove-filter?filter=email"]');
      expect(removeLink).toHaveLength(1);
      expect(removeLink.text()).toContain("user@example.com");
      expect(removeLink.find(".govuk-visually-hidden").text()).toContain("Remove this filter");
      const clearLink = $('a[href="/user-management/clear-filters"]');
      expect(clearLink).toHaveLength(1);
      expect(clearLink.text().trim()).toBe(en.clearFiltersButton);
    });

    it("should render pagination when there is more than one page", () => {
      const data = {
        ...baseData,
        currentPage: 1,
        totalPages: 2,
        paginationNext: { href: "/user-management?page=2" },
        paginationItems: [
          { number: 1, current: true, href: "/user-management?page=1" },
          { number: 2, current: false, href: "/user-management?page=2" }
        ]
      };

      const { $ } = render(env, TEMPLATE, data);

      expect($(".govuk-pagination")).toHaveLength(1);
      expect($('.govuk-pagination a[href="/user-management?page=2"]').length).toBeGreaterThan(0);
    });

    it("should not render the results table when there are no results", () => {
      const data = { ...baseData, userRows: [], totalCount: 0, totalPages: 0 };

      const { $ } = render(env, TEMPLATE, data);

      expect($(".govuk-table")).toHaveLength(0);
    });

    it("should not render an error summary when there are no errors", () => {
      const data = { ...baseData };

      const { $ } = render(env, TEMPLATE, data);

      assertNoErrors($);
    });

    it("should render an error summary when a no-results error exists", () => {
      const data = {
        ...baseData,
        totalCount: 0,
        userRows: [],
        totalPages: 0,
        errors: [{ text: en.noResultsError, href: "#email" }]
      };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.noResultsError]);
    });
  });

  describe("Welsh content", () => {
    it("should render the Welsh heading and controls", () => {
      const data = { ...baseData, ...cy };

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1.govuk-heading-xl").text().trim()).toBe(cy.pageTitle);
      expect($("button.govuk-button").text().trim()).toBe(cy.applyFiltersButton);
      expect($("p.govuk-body").first().text().trim()).toBe(cy.resultsCount(1));
    });

    it("should render the Welsh error summary", () => {
      const data = {
        ...baseData,
        ...cy,
        totalCount: 0,
        userRows: [],
        totalPages: 0,
        errors: [{ text: cy.noResultsError, href: "#email" }]
      };

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [cy.noResultsError]);
    });
  });

  describe("Filter panel order", () => {
    it("should render the filter hint first and the apply button last in the filter options", () => {
      const { $ } = render(env, TEMPLATE, { ...baseData, filterPanel: webCoreEn.filterPanel });
      const options = $(".moj-filter__options").children();

      expect(options.first().attr("id")).toBe("filter-hint");
      expect(options.first().text().trim()).toBe(webCoreEn.filterPanel.hint);
      expect(options.last().is("button.govuk-button")).toBe(true);
      expect(options.last().attr("aria-describedby")).toBe("filter-hint");
      expect($(".moj-filter__options > button.govuk-button")).toHaveLength(1);
    });

    it("should render the Welsh filter hint", () => {
      const { $ } = render(env, TEMPLATE, { ...baseData, ...cy, filterPanel: webCoreCy.filterPanel });

      expect($("#filter-hint").text().trim()).toBe(webCoreCy.filterPanel.hint);
    });
  });
});
