import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrationCy, migrationEn } from "@hmcts/migration";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type { CheerioAPI } from "cheerio";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-reverse-users/index.njk";
const COLUMN = { started: 0, type: 1, options: 2, status: 3, users: 4, subscriptions: 5, details: 6 };

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([
    path.join(__dirname, "../../"),
    path.join(__dirname, "../../../../../../libs/web-core/src/views"),
    path.join(__dirname, "../../../../../../libs/migration/src/templates/views")
  ]);
});

function buildHistoryRow(overrides = {}) {
  return {
    runId: "run-1",
    startedAt: "1 December 2026 at 10:00",
    modeText: "Migration",
    isDryRun: false,
    statusTag: { text: "Completed", classes: "govuk-tag--green" },
    optionsText: "All records",
    usersCounts: ["2 migrated", "3 skipped", "0 failed"],
    subscriptionsCounts: ["3 migrated", "4 skipped", "2 failed"],
    href: "/migration-reverse-users-run/run-1",
    linkLabel: "run started at 1 December 2026 at 10:00",
    ...overrides
  };
}

function summaryRow(locale: typeof en | typeof cy, key: "missingOrDifferent" | "lastReverseMigration", value: string) {
  return { key: { text: locale.summary[key] }, value: { text: value } };
}

function summaryValueFor($: CheerioAPI, key: string) {
  const row = $("#migration-summary .govuk-summary-list__row").filter((_, element) => $(element).find(".govuk-summary-list__key").text().trim() === key);
  return row.find(".govuk-summary-list__value").text().trim();
}

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  const m = locale === cy ? migrationCy : migrationEn;
  return render(env, TEMPLATE, {
    ...locale,
    lngParam: locale === cy ? "?lng=cy" : "",
    isConfigured: true,
    notConfiguredText: m.reverseUsers.notConfigured,
    summaryRows: [summaryRow(locale, "missingOrDifferent", locale.summary.needsDryRun), summaryRow(locale, "lastReverseMigration", locale.summary.noRunsYet)],
    scopeLabels: m.reverseUsers.scopes,
    history: [],
    fieldErrors: {},
    data: {},
    ...overrides
  });
}

describe("migration-reverse-users template", () => {
  it("should put the warning text above the summary, both full width, and the form at two-thirds", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.pageTitle);
    expect($("#top-warning.govuk-warning-text").text()).toContain(en.topWarning);
    expect($("#top-warning").closest(".govuk-grid-column-full")).toHaveLength(1);
    expect($("#migration-summary").closest(".govuk-grid-column-full")).toHaveLength(1);
    expect($("form#migration-options").closest(".govuk-grid-column-two-thirds")).toHaveLength(1);
    expect($('form#migration-options[method="post"][action="/migration-reverse-users"][novalidate]')).toHaveLength(1);
    expect($('a.govuk-back-link[href="/migration"]').text()).toBe(en.back);
    assertNoErrors($);
  });

  it("should offer all records or a date range, revealing the dates with their hint", () => {
    const { $ } = renderPage();

    expect($("legend").first().text()).toContain(en.formLegend);
    expect(
      $('input[name="scope"]')
        .map((_, input) => $(input).val())
        .get()
    ).toEqual(["ALL", "DATE_RANGE"]);
    expect($('label[for="scope-2"]').text()).toContain("Records created or changed between dates");
    const reveal = $("#conditional-scope-2");
    expect(reveal.text()).toContain(en.dateRangeHint);
    expect(reveal.find('input[name="changedFrom-day"]')).toHaveLength(1);
    expect(reveal.find('input[name="changedTo-year"]')).toHaveLength(1);
    expect($('input[name="scope"][value="DATE_RANGE"]').attr("data-aria-controls")).toBe("conditional-scope-2");
  });

  it("should put Dry run first, so Enter takes the safe action, and Start reverse migration as a warning button", () => {
    const { $ } = renderPage();

    const buttons = $("form#migration-options button");
    expect(buttons).toHaveLength(2);
    expect(buttons.eq(0).attr("value")).toBe("dryRun");
    expect(buttons.eq(0).text()).toContain(en.dryRunButton);
    expect(buttons.eq(1).attr("value")).toBe("start");
    expect(buttons.eq(1).text()).toContain("Start reverse migration");
    expect(buttons.eq(1).hasClass("govuk-button--warning")).toBe(true);
  });

  it("should link the error summary to the date part and mark the inline error and parts", () => {
    const text = en.validation.changedFrom.missingParts(["month"]);
    const { $ } = renderPage({
      errors: [
        { text, href: "#changedFrom-month" },
        { text: en.validation.changedTo.required, href: "#changedTo-day" }
      ],
      fieldErrors: {
        changedFrom: { text, highlight: ["month"] },
        changedTo: { text: en.validation.changedTo.required, highlight: ["day", "month", "year"] }
      },
      data: { scope: "DATE_RANGE", "changedFrom-day": "1", "changedFrom-year": "2001" }
    });

    assertErrorSummary($, ["The date records were created or changed from must include a month", en.validation.changedTo.required]);
    expect($('.govuk-error-summary a[href="#changedFrom-month"]')).toHaveLength(1);
    expect($('.govuk-error-summary a[href="#changedTo-day"]')).toHaveLength(1);
    expect($(".govuk-error-summary").closest(".govuk-grid-column-full")).toHaveLength(1);
    expect($("#changedFrom-error").text()).toContain("must include a month");
    expect($("#changedFrom-month").hasClass("govuk-input--error")).toBe(true);
    expect($("#changedFrom-day").hasClass("govuk-input--error")).toBe(false);
    expect($("#changedFrom-day").val()).toBe("1");
    expect($("#changedTo-year").hasClass("govuk-input--error")).toBe(true);
    expect($('input[name="scope"][value="DATE_RANGE"]').is(":checked")).toBe(true);
  });

  it("should show the scope error inline and link it", () => {
    const { $ } = renderPage({
      errors: [{ text: en.validation.scopeRequired, href: "#scope" }],
      fieldErrors: { scope: { text: en.validation.scopeRequired, highlight: [] } }
    });

    assertErrorSummary($, [en.validation.scopeRequired]);
    expect($("#scope-error").text()).toContain(en.validation.scopeRequired);
    expect($("input#scope")).toHaveLength(1);
  });

  it("should show the dry run's figure under Missing from OG CaTH or different", () => {
    const value = en.summary.fromDryRun(2, 4, "1 December 2026 at 10:00", "dry@example.com");
    const { $ } = renderPage({ summaryRows: [summaryRow(en, "missingOrDifferent", value)] });

    expect(summaryValueFor($, en.summary.missingOrDifferent)).toBe(
      "2 users and 4 subscriptions, from the dry run of all records at 1 December 2026 at 10:00 by dry@example.com"
    );
  });

  it("should ask for a dry run of all records, and say there are no reverse migrations yet", () => {
    const { $ } = renderPage();

    expect(summaryValueFor($, en.summary.missingOrDifferent)).toBe("Run a dry run of all records to see what is missing from OG CaTH");
    expect(summaryValueFor($, en.summary.lastReverseMigration)).toBe("No reverse migrations yet");
  });

  it("should replace the form with the not configured message", () => {
    const { $ } = renderPage({ isConfigured: false });

    expect($("form")).toHaveLength(0);
    expect($("#not-configured").text()).toContain("Migration to OG CaTH is not configured in this environment.");
  });

  it("should replace the form with a linked message while a run of any area is in progress", () => {
    const { $ } = renderPage({ activeRun: { text: "A migration of users is already in progress", href: "/migration-users-run/run-9" } });

    expect($("form")).toHaveLength(0);
    expect($("#active-run").text()).toContain("A migration of users is already in progress");
    expect($('#active-run a[href="/migration-users-run/run-9"]').text()).toBe(en.viewActiveRun);
  });

  it("should say no runs have happened when the history is empty", () => {
    const { $ } = renderPage();

    expect($("#no-runs").text()).toContain(en.noRuns);
    expect($("#run-history")).toHaveLength(0);
  });

  it("should tag every status with its colour, dry runs with a grey Dry run tag, and show counts as plain lines", () => {
    const { $ } = renderPage({
      history: [
        buildHistoryRow({ statusTag: { text: "Completed", classes: "govuk-tag--green" } }),
        buildHistoryRow({ statusTag: { text: "In progress", classes: "govuk-tag--blue" } }),
        buildHistoryRow({ statusTag: { text: "Failed", classes: "govuk-tag--red" }, reasonText: "Stopped: too many failures" }),
        buildHistoryRow({ statusTag: { text: "Completed with errors", classes: "govuk-tag--orange" }, isDryRun: true, modeText: "Dry run" })
      ]
    });

    const rows = $("#run-history tbody tr");
    expect(rows).toHaveLength(4);
    const statusTag = (row: number) => rows.eq(row).find("td").eq(COLUMN.status).find(".govuk-tag");
    expect(statusTag(0).hasClass("govuk-tag--green")).toBe(true);
    expect(statusTag(1).hasClass("govuk-tag--blue")).toBe(true);
    expect(statusTag(2).hasClass("govuk-tag--red")).toBe(true);
    expect(rows.eq(2).find("td").eq(COLUMN.status).text()).toContain("Stopped: too many failures");
    expect(statusTag(3).hasClass("govuk-tag--orange")).toBe(true);
    expect(rows.eq(3).find("td").eq(COLUMN.type).find(".govuk-tag--grey").text().trim()).toBe("Dry run");
    expect(rows.eq(0).find("td").eq(COLUMN.type).find(".govuk-tag")).toHaveLength(0);
    expect(
      rows
        .eq(0)
        .find("td")
        .eq(COLUMN.users)
        .find("ul.migration-counts > li")
        .map((_, line) => $(line).text().trim())
        .get()
    ).toEqual(["2 migrated", "3 skipped", "0 failed"]);
    expect($("#run-history thead th").eq(COLUMN.options).text()).toBe("Records selected");
    expect($("#run-history thead th")).toHaveLength(7);
    expect(rows.eq(0).find("td").eq(COLUMN.details).find('a[href="/migration-reverse-users-run/run-1"]')).toHaveLength(1);
  });

  it("should show the notification banner for a latest run that needs attention, full width", () => {
    const { $ } = renderPage({
      latestRunBanner: { title: en.latestRunProblem, text: "The run finished as failed.", href: "/migration-reverse-users-run/run-1" }
    });

    expect($(".govuk-notification-banner__title").text()).toContain(en.latestRunProblem);
    expect($('.govuk-notification-banner a[href="/migration-reverse-users-run/run-1"]').text()).toBe(en.viewRun);
    expect($(".govuk-notification-banner").closest(".govuk-grid-column-full")).toHaveLength(1);
  });

  it("should render Welsh content and keep the language on the form", () => {
    const { $ } = renderPage({ history: [buildHistoryRow()] }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($("#top-warning").text()).toContain(cy.topWarning);
    expect($('form#migration-options[action="/migration-reverse-users?lng=cy"]')).toHaveLength(1);
    expect($('label[for="scope"]').text()).toContain(migrationCy.reverseUsers.scopes.ALL);
    expect($("#run-history thead th").first().text()).toBe(cy.historyLabels.started);
    expect($('a.govuk-back-link[href="/migration?lng=cy"]').text()).toBe(cy.back);
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    expect(Object.keys(en.summary).sort()).toEqual(Object.keys(cy.summary).sort());
    expect(Object.keys(en.validation.changedFrom).sort()).toEqual(Object.keys(cy.validation.changedFrom).sort());
  });
});
