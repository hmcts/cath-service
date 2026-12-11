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
const TEMPLATE = "(system-admin)/migration-users/index.njk";
const COLUMN = { started: 0, type: 1, options: 2, status: 3, users: 4, subscriptions: 5, details: 6 };

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function buildHistoryRow(overrides = {}) {
  return {
    runId: "run-1",
    startedAt: "30 November 2026 at 10:00",
    startedByEmail: "admin@example.com",
    isScheduled: false,
    startedByText: "admin@example.com",
    modeText: "Migration",
    isDryRun: false,
    statusTag: { text: "Completed", classes: "govuk-tag--green" },
    optionsText: "All users",
    usersCounts: ["6 migrated", "1 skipped", "1 failed"],
    subscriptionsCounts: ["7 migrated", "3 skipped", "2 failed"],
    href: "/migration-users-run/run-1",
    linkLabel: "run started at 30 November 2026 at 10:00",
    ...overrides
  };
}

function newDataRow(locale: typeof en | typeof cy, value: string) {
  return { key: { text: locale.summary.newData }, value: { text: value } };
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
    notConfiguredText: m.notConfigured,
    summaryRows: [{ key: { text: locale.summary.aiUsers }, value: { text: "40" } }],
    scopeLabels: m.scopes,
    history: [],
    fieldErrors: {},
    data: {},
    ...overrides
  });
}

describe("migration-users template", () => {
  it("should render the heading, summary panel and options form", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.pageTitle);
    expect($("#migration-summary .govuk-summary-list__key").text()).toContain(en.summary.aiUsers);
    expect($("#migration-summary .govuk-summary-list__value").text()).toContain("40");
    expect($("#migration-summary").closest(".govuk-grid-column-full")).toHaveLength(1);
    expect($('form#migration-options[method="post"][action="/migration-users"][novalidate]')).toHaveLength(1);
    expect($("legend").first().text()).toContain(en.formLegend);
    expect(
      $('input[name="scope"]')
        .map((_, input) => $(input).val())
        .get()
    ).toEqual(["ALL", "DATE_RANGE", "INDIVIDUAL"]);
    expect($('label[for="scope-2"]').text()).toContain("Users who last signed in between dates");
    expect($('a.govuk-back-link[href="/migration"]').text()).toBe(en.back);
    assertNoErrors($);
  });

  it("should reveal the date inputs with their hint, and the search, under their radios", () => {
    const { $ } = renderPage();

    const dateReveal = $("#conditional-scope-2");
    expect(dateReveal.text()).toContain(en.dateRangeHint);
    expect(dateReveal.find('input[name="lastSignedInFrom-day"]')).toHaveLength(1);
    expect(dateReveal.find('input[name="lastSignedInTo-year"]')).toHaveLength(1);
    expect($('input[name="scope"][value="DATE_RANGE"]').attr("data-aria-controls")).toBe("conditional-scope-2");

    const search = $("#conditional-scope-3 input#individualQuery");
    expect(search.attr("spellcheck")).toBe("false");
    expect(search.attr("autocomplete")).toBe("off");
    expect($('label[for="individualQuery"]').text()).toContain(en.individualQueryLabel);
  });

  it("should put Dry run first, so Enter takes the safe action, and Start migration as a warning button", () => {
    const { $ } = renderPage();

    const buttons = $("form#migration-options button");
    expect(buttons).toHaveLength(2);
    expect(buttons.eq(0).attr("value")).toBe("dryRun");
    expect(buttons.eq(0).text()).toContain(en.dryRunButton);
    expect(buttons.eq(1).attr("value")).toBe("start");
    expect(buttons.eq(1).hasClass("govuk-button--warning")).toBe(true);
  });

  it("should have only the options form, with no Check for new data form", () => {
    const { $ } = renderPage();

    expect($("form")).toHaveLength(1);
    expect($("form#check-for-new-data")).toHaveLength(0);
    expect($('form[action^="/migration-users-check"]')).toHaveLength(0);
    expect($(".govuk-button--secondary")).toHaveLength(0);
  });

  it("should show what the all-users dry run would migrate under New data available", () => {
    const value = en.summary.newDataFromDryRun(6, 7, "30 November 2026 at 10:00", "dry-runner@example.com");
    const { $ } = renderPage({ summaryRows: [newDataRow(en, value)] });

    expect(summaryValueFor($, en.summary.newData)).toBe(
      "6 users and 7 subscriptions would be migrated, from the dry run of all users at 30 November 2026 at 10:00 by dry-runner@example.com"
    );
  });

  it("should ask for a dry run of all users under New data available when there is no up-to-date figure", () => {
    const { $ } = renderPage({ summaryRows: [newDataRow(en, en.summary.newDataNeedsDryRun)] });

    expect(summaryValueFor($, en.summary.newData)).toBe("Run a dry run of all users to see what would be migrated");
    expect($("#migration-summary").text()).not.toContain("would be migrated, from");
  });

  it("should link the error summary to the fields and mark them in error", () => {
    const { $ } = renderPage({
      errors: [
        { text: en.validation.lastSignedInFrom.missingParts(["month"]), href: "#lastSignedInFrom-month" },
        { text: en.validation.lastSignedInTo.required, href: "#lastSignedInTo-day" }
      ],
      fieldErrors: {
        lastSignedInFrom: { text: en.validation.lastSignedInFrom.missingParts(["month"]), highlight: ["month"] },
        lastSignedInTo: { text: en.validation.lastSignedInTo.required, highlight: ["day", "month", "year"] }
      },
      data: { scope: "DATE_RANGE", "lastSignedInFrom-day": "1", "lastSignedInFrom-year": "2026" }
    });

    assertErrorSummary($, ["The date users last signed in from must include a month", en.validation.lastSignedInTo.required]);
    expect($('.govuk-error-summary a[href="#lastSignedInFrom-month"]')).toHaveLength(1);
    expect($(".govuk-error-summary").closest(".govuk-grid-column-full")).toHaveLength(1);
    expect($("form#migration-options").closest(".govuk-grid-column-two-thirds")).toHaveLength(1);
    expect($("#lastSignedInFrom-error").text()).toContain("must include a month");
    expect($("#lastSignedInFrom-month").hasClass("govuk-input--error")).toBe(true);
    expect($("#lastSignedInFrom-day").hasClass("govuk-input--error")).toBe(false);
    expect($("#lastSignedInFrom-day").val()).toBe("1");
    expect($("#lastSignedInTo-year").hasClass("govuk-input--error")).toBe(true);
    expect($('input[name="scope"][value="DATE_RANGE"]').is(":checked")).toBe(true);
  });

  it("should show the scope and individual search errors inline", () => {
    const { $ } = renderPage({
      errors: [{ text: en.validation.scopeRequired, href: "#scope" }],
      fieldErrors: { scope: { text: en.validation.scopeRequired, highlight: [] }, individualQuery: { text: en.lookupErrors.notFound, highlight: [] } },
      data: { individualQuery: "nobody@example.com" }
    });

    expect($("#scope-error").text()).toContain(en.validation.scopeRequired);
    expect($("input#scope")).toHaveLength(1);
    expect($("#individualQuery-error").text()).toContain(en.lookupErrors.notFound);
    expect($("#individualQuery").val()).toBe("nobody@example.com");
  });

  it("should replace the forms with a message while a migration is running", () => {
    const { $ } = renderPage({ activeRun: { text: "A migration of users is already in progress", href: "/migration-users-run/run-1" } });

    expect($("form")).toHaveLength(0);
    expect($("#active-run").text()).toContain("A migration of users is already in progress");
    expect($('#active-run a[href="/migration-users-run/run-1"]').text()).toBe(en.viewActiveRun);
  });

  it("should not link a running migration of another area", () => {
    const { $ } = renderPage({ activeRun: { text: "A migration of publications is already in progress" } });

    expect($("#active-run a")).toHaveLength(0);
  });

  it("should replace the forms with the not configured message", () => {
    const { $ } = renderPage({ isConfigured: false });

    expect($("form")).toHaveLength(0);
    expect($("#not-configured").text()).toContain(migrationEn.notConfigured);
  });

  it("should say no runs have happened when the history is empty", () => {
    const { $ } = renderPage();

    expect($("#no-runs").text()).toContain(en.noRuns);
    expect($("#run-history")).toHaveLength(0);
  });

  it("should tag every status with its colour and text, and dry runs with a grey Dry run tag", () => {
    const { $ } = renderPage({
      history: [
        buildHistoryRow({ statusTag: { text: "Completed", classes: "govuk-tag--green" } }),
        buildHistoryRow({ statusTag: { text: "In progress", classes: "govuk-tag--blue" } }),
        buildHistoryRow({ statusTag: { text: "Failed", classes: "govuk-tag--red" }, reasonText: "Interrupted" }),
        buildHistoryRow({ statusTag: { text: "Completed with errors", classes: "govuk-tag--orange" }, isDryRun: true, modeText: "Dry run" })
      ]
    });

    const rows = $("#run-history tbody tr");
    expect(rows).toHaveLength(4);
    const statusTag = (row: number) => rows.eq(row).find("td").eq(COLUMN.status).find(".govuk-tag");
    expect(statusTag(0).hasClass("govuk-tag--green")).toBe(true);
    expect(statusTag(1).hasClass("govuk-tag--blue")).toBe(true);
    expect(statusTag(2).hasClass("govuk-tag--red")).toBe(true);
    expect(rows.eq(2).find("td").eq(COLUMN.status).text()).toContain("Interrupted");
    expect(statusTag(3).text().trim()).toBe("Completed with errors");
    expect(statusTag(3).hasClass("govuk-tag--orange")).toBe(true);
    expect(rows.eq(3).find("td").eq(COLUMN.type).find(".govuk-tag--grey").text().trim()).toBe("Dry run");
    expect(rows.eq(0).find("td").eq(COLUMN.type).find(".govuk-tag")).toHaveLength(0);
  });

  it("should show the start time, options, counts and a link with hidden context, but not who started the run", () => {
    const { $ } = renderPage({ history: [buildHistoryRow()] });

    const cells = $("#run-history tbody tr").first().find("td");
    expect(cells.eq(COLUMN.started).text()).toBe("30 November 2026 at 10:00");
    expect(cells.eq(COLUMN.options).text()).toBe("All users");
    expect(cells.eq(COLUMN.details).find('a[href="/migration-users-run/run-1"] .govuk-visually-hidden').text()).toContain("run started at");
    expect($("#run-history thead th")).toHaveLength(7);
    expect($("#run-history").text()).not.toContain("admin@example.com");
  });

  it("should mark a scheduled run as Scheduled in its Type cell, without an email", () => {
    const scheduled = buildHistoryRow({ startedByEmail: null, isScheduled: true, startedByText: migrationEn.triggers.SCHEDULED });
    const { $ } = renderPage({ history: [scheduled, buildHistoryRow({ runId: "run-2" })] });

    const rows = $("#run-history tbody tr");
    expect(rows.eq(0).find("td").eq(COLUMN.type).find(".migration-run-trigger").text().trim()).toBe(migrationEn.triggers.SCHEDULED);
    expect(rows.eq(1).find("td").eq(COLUMN.type).find(".migration-run-trigger")).toHaveLength(0);
    expect($("#run-history").text()).not.toContain("null");
    expect($("#run-history").text()).not.toContain("admin@example.com");
  });

  it("should mark a scheduled run in Welsh", () => {
    const scheduled = buildHistoryRow({ startedByEmail: null, isScheduled: true, startedByText: migrationCy.triggers.SCHEDULED });
    const { $ } = renderPage({ history: [scheduled] }, cy);

    expect($("#run-history .migration-run-trigger").text().trim()).toBe(migrationCy.triggers.SCHEDULED);
  });

  it("should show each count on its own line as plain text, without tags", () => {
    const { $ } = renderPage({ history: [buildHistoryRow()] });

    const cells = $("#run-history tbody tr").first().find("td");
    const lines = (column: number) =>
      cells
        .eq(column)
        .find("ul.migration-counts > li")
        .map((_, line) => $(line).text().trim())
        .get();
    expect(lines(COLUMN.users)).toEqual(["6 migrated", "1 skipped", "1 failed"]);
    expect(lines(COLUMN.subscriptions)).toEqual(["7 migrated", "3 skipped", "2 failed"]);
    expect(cells.eq(COLUMN.users).find(".govuk-tag")).toHaveLength(0);
    expect(cells.eq(COLUMN.subscriptions).find(".govuk-tag")).toHaveLength(0);
  });

  it("should show a notification banner for a latest run that needs attention", () => {
    const { $ } = renderPage({ latestRunBanner: { title: en.latestRunProblem, text: "The run finished as failed.", href: "/migration-users-run/run-1" } });

    expect($(".govuk-notification-banner__title").text()).toContain(en.latestRunProblem);
    expect($(".govuk-notification-banner").text()).toContain("The run finished as failed.");
    expect($('.govuk-notification-banner a[href="/migration-users-run/run-1"]').text()).toBe(en.viewRun);
    expect($(".govuk-notification-banner").closest(".govuk-grid-column-full")).toHaveLength(1);
  });

  it("should render Welsh content and keep the language on form actions", () => {
    const { $ } = renderPage({ history: [buildHistoryRow()] }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($('form#migration-options[action="/migration-users?lng=cy"]')).toHaveLength(1);
    expect($("form")).toHaveLength(1);
    expect($('label[for="scope"]').text()).toContain(migrationCy.scopes.ALL);
    expect($("#run-history thead th").first().text()).toBe(cy.historyLabels.started);
    expect($('a.govuk-back-link[href="/migration?lng=cy"]').text()).toBe(cy.back);
  });

  it("should show the Welsh New data available text", () => {
    const { $ } = renderPage({ summaryRows: [newDataRow(cy, cy.summary.newDataNeedsDryRun)] }, cy);

    expect(summaryValueFor($, cy.summary.newData)).toBe(cy.summary.newDataNeedsDryRun);
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    expect(Object.keys(en.summary).sort()).toEqual(Object.keys(cy.summary).sort());
  });
});
