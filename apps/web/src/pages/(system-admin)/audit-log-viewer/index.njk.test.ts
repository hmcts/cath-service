import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import { en as webCoreEn } from "@hmcts/web-core";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(system-admin)/audit-log-viewer/index.njk";

interface RenderDataOptions {
  logs?: Array<{ id: string; timestamp: string; userEmail: string | null; action: string }>;
  errors?: Record<string, { text: string; href: string }> | null;
  errorList?: Array<{ text: string; href: string }> | null;
  filters?: Record<string, unknown>;
  totalPages?: number;
  currentPage?: number;
}

const buildData = ({
  logs = [],
  errors = null,
  errorList = null,
  filters = { email: "", userId: "", day: "", month: "", year: "", actions: [] },
  totalPages = 1,
  currentPage = 1
}: RenderDataOptions = {}) => ({
  ...en,
  title: en.listTitle,
  logs,
  totalCount: logs.length,
  currentPage,
  totalPages,
  filters,
  filters_heading: en.filters.heading,
  selectedFiltersText: en.filters.selectedFilters,
  clearFiltersText: en.filters.clearFilters,
  applyFiltersText: en.filters.applyFilters,
  emailLabel: en.filters.emailLabel,
  userIdLabel: en.filters.userIdLabel,
  userIdHint: en.filters.userIdHint,
  dateLabel: en.filters.dateLabel,
  dateHint: en.filters.dateHint,
  dayLabel: en.filters.dayLabel,
  monthLabel: en.filters.monthLabel,
  yearLabel: en.filters.yearLabel,
  actionsLabel: en.filters.actionsLabel,
  timestampHeader: en.tableHeaders.timestamp,
  emailHeader: en.tableHeaders.email,
  actionHeader: en.tableHeaders.action,
  viewHeader: en.tableHeaders.view,
  tableCaption: en.tableCaption,
  viewLinkText: en.viewLink,
  noResultsText: en.noResults,
  backToTopText: en.backToTop,
  scheduledJobLabel: en.scheduledJobLabel,
  availableActions: [{ value: "USER_LOGIN", text: "User login" }],
  errors,
  errorList
});

describe("audit-log-viewer template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
  });

  describe("English content", () => {
    it("should render the page heading and filter panel", () => {
      const data = buildData();

      const { $ } = render(env, TEMPLATE, data);

      expect($("h1#top").text()).toContain(en.listTitle);
      expect($("h2").text()).toContain(en.filters.heading);
      expect($('a[href="/audit-log-viewer"]').text()).toContain(en.filters.clearFilters);
      expect($('button:contains("Apply filters")').length).toBeGreaterThan(0);
    });

    it("should render the filter inputs with labels", () => {
      const data = buildData();

      const { $ } = render(env, TEMPLATE, data);

      expect($("#email")).toHaveLength(1);
      expect($("#userId")).toHaveLength(1);
      expect($("label[for='email']").text()).toContain(en.filters.emailLabel);
      expect($("label[for='userId']").text()).toContain(en.filters.userIdLabel);
      expect($("input[name='day']")).toHaveLength(1);
      expect($("input[name='actions']")).toHaveLength(1);
    });

    it("should render a table of logs with view links", () => {
      const logs = [
        { id: "log-1", timestamp: "01/01/2026 09:00:00", userEmail: "user1@example.com", action: "USER_LOGIN" },
        { id: "log-2", timestamp: "02/01/2026 10:00:00", userEmail: "user2@example.com", action: "USER_LOGOUT" }
      ];
      const data = buildData({ logs });

      const { $ } = render(env, TEMPLATE, data);

      expect($("table.govuk-table tbody tr")).toHaveLength(2);
      expect($("th").text()).toContain(en.tableHeaders.timestamp);
      expect($("table").text()).toContain("user1@example.com");
      expect($('a[href="/audit-log-details?id=log-1"]')).toHaveLength(1);
      expect($('a[href="/audit-log-details?id=log-1"]').text()).toContain(en.viewLink);
    });

    it("should render a visible Actions header and a visually hidden caption", () => {
      const logs = [{ id: "log-1", timestamp: "01/01/2026 09:00:00", userEmail: "user1@example.com", action: "USER_LOGIN" }];
      const { $ } = render(env, TEMPLATE, buildData({ logs }));

      const headers = $("table thead th");
      expect(headers).toHaveLength(4);
      headers.each((_, el) => {
        expect($(el).text().trim()).not.toBe("");
        expect($(el).find(".govuk-visually-hidden")).toHaveLength(0);
      });
      expect(headers.last().text().trim()).toBe(en.tableHeaders.view);

      const caption = $("table caption");
      expect(caption).toHaveLength(1);
      expect(caption.text().trim()).toBe(en.tableCaption);
      expect(caption.hasClass("govuk-visually-hidden")).toBe(true);
    });

    it("should escape the user email in the table", () => {
      const logs = [{ id: "log-1", timestamp: "t", userEmail: "<b>x</b>@example.com", action: "USER_LOGIN" }];
      const { $ } = render(env, TEMPLATE, buildData({ logs }));

      expect($("table tbody b")).toHaveLength(0);
      expect($("table tbody .audit-log-layout__word-break").text()).toBe("<b>x</b>@example.com");
    });

    it("should render the no results message when there are no logs", () => {
      const data = buildData({ logs: [] });

      const { $ } = render(env, TEMPLATE, data);

      expect($("table.govuk-table")).toHaveLength(0);
      expect($(".govuk-body").text()).toContain(en.noResults);
    });

    it("should render pagination links when there is more than one page", () => {
      const data = buildData({ logs: [{ id: "log-1", timestamp: "t", userEmail: "e", action: "a" }], totalPages: 3, currentPage: 2 });

      const { $ } = render(env, TEMPLATE, data);

      expect($("nav.govuk-pagination")).toHaveLength(1);
      expect($(".govuk-pagination__prev a").attr("href")).toContain("page=1");
      expect($(".govuk-pagination__next a").attr("href")).toContain("page=3");
    });

    it("should not render an error summary when there are no errors", () => {
      const data = buildData();

      const { $ } = render(env, TEMPLATE, data);

      assertNoErrors($);
    });
  });

  describe("Entries written by scheduled jobs", () => {
    const EMAIL_COLUMN = 1;
    const logs = [
      { id: "log-1", timestamp: "03/12/2026 02:00:00", userEmail: null, action: "Migrate Users Scheduled Run Started" },
      { id: "log-2", timestamp: "03/12/2026 09:00:00", userEmail: "admin@example.com", action: "Migrate Users" }
    ];

    it("should show the scheduled job label in place of a null email, and never the text null", () => {
      const { $ } = render(env, TEMPLATE, buildData({ logs }));

      const rows = $("table.govuk-table tbody tr");
      expect(rows.eq(0).find("td").eq(EMAIL_COLUMN).text().trim()).toBe(en.scheduledJobLabel);
      expect($("table.govuk-table tbody").text()).not.toContain("null");
    });

    it("should still show the email for an entry with an actor", () => {
      const { $ } = render(env, TEMPLATE, buildData({ logs }));

      const rows = $("table.govuk-table tbody tr");
      expect(rows.eq(1).find("td").eq(EMAIL_COLUMN).text().trim()).toBe("admin@example.com");
    });

    it("should escape the email it shows", () => {
      const { $ } = render(env, TEMPLATE, buildData({ logs: [{ id: "log-3", timestamp: "t", userEmail: "<b>x</b>@example.com", action: "a" }] }));

      expect($("table.govuk-table tbody b")).toHaveLength(0);
      expect($("table.govuk-table tbody tr td").eq(EMAIL_COLUMN).text().trim()).toBe("<b>x</b>@example.com");
    });
  });

  describe("Error states", () => {
    it("should render the error summary with validation messages", () => {
      const errors = {
        email: { text: en.invalidEmail, href: "#email" },
        date: { text: en.invalidDate, href: "#date-day" }
      };
      const data = buildData({ errors, errorList: Object.values(errors) });

      const { $ } = render(env, TEMPLATE, data);

      assertErrorSummary($, [en.invalidEmail, en.invalidDate]);
    });

    it("should link the date error to the day input and mark every date input as in error", () => {
      const errors = { date: { text: en.invalidDate, href: "#date-day" } };
      const data = buildData({ errors, errorList: Object.values(errors) });

      const { $ } = render(env, TEMPLATE, data);

      const summaryHref = $(".govuk-error-summary__list a").attr("href");
      expect(summaryHref).toBe("#date-day");
      expect($(summaryHref as string)).toHaveLength(1);
      expect($("#date .govuk-input--error")).toHaveLength(3);
    });

    it("should not mark the date inputs as in error when only the email is invalid", () => {
      const errors = { email: { text: en.invalidEmail, href: "#email" } };
      const data = buildData({ errors, errorList: Object.values(errors) });

      const { $ } = render(env, TEMPLATE, data);

      expect($("#date .govuk-input--error")).toHaveLength(0);
    });
  });

  describe("Filter panel order", () => {
    it("should render the filter hint first and the apply button last in the filter options", () => {
      const { $ } = render(env, TEMPLATE, { ...buildData(), filterPanel: webCoreEn.filterPanel });
      const options = $(".moj-filter__options").children();

      expect(options.first().attr("id")).toBe("filter-hint");
      expect(options.first().text().trim()).toBe(webCoreEn.filterPanel.hint);
      expect(options.last().is("button.govuk-button")).toBe(true);
      expect(options.last().attr("aria-describedby")).toBe("filter-hint");
      expect($(".moj-filter__options > button.govuk-button")).toHaveLength(1);
    });
  });
});
