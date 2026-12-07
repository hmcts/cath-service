import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-locations/index.njk";
const DOWNLOAD_HREF = "/migration-locations-download?runId=run-1";
const COLUMN = { started: 0, runBy: 1, type: 2, status: 3, added: 4, file: 10 };

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function buildRun(overrides = {}) {
  return {
    started: "3 December 2026 at 10:05",
    runBy: "admin@example.com",
    isDryRun: true,
    statusText: en.statuses.COMPLETED,
    statusClass: "govuk-tag--green",
    reason: null,
    counts: ["280", "5", "10", "3", "2", "1"],
    downloadHref: DOWNLOAD_HREF,
    ...overrides
  };
}

function buildOutcome(overrides = {}) {
  return {
    kind: "dryRun",
    title: en.outcome.dryRunCompleteTitle,
    counts: [
      { label: en.counts.added, value: "280" },
      { label: en.counts.changed, value: "5" }
    ],
    isBlocked: false,
    blockingIssueCount: 0,
    downloadHref: DOWNLOAD_HREF,
    ...overrides
  };
}

function renderPage(overrides = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    lngParam: locale === cy ? "?lng=cy" : "",
    outcomeText: locale.outcome,
    notRemovedText: locale.notRemoved,
    summaryRows: [
      { key: { text: locale.summary.aiLocations }, value: { text: "27" } },
      { key: { text: locale.summary.ogLocations }, value: { text: "300" } }
    ],
    outcome: buildOutcome(),
    startMigrationHref: "/migration-locations-confirm?dryRunId=run-1",
    runs: [buildRun()],
    notRemoved: [],
    ...overrides
  });
}

describe("migration-locations template", () => {
  it("should render the heading, back link and summary of counts", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toBe(en.pageTitle);
    expect($('a.govuk-back-link[href="/migration"]').text()).toBe(en.back);
    expect($("#location-migration-summary .govuk-summary-list__key").first().text().trim()).toBe(en.summary.aiLocations);
    expect($("#location-migration-summary .govuk-summary-list__value").first().text().trim()).toBe("27");
    assertNoErrors($);
  });

  it("should show a completed dry run's counts, say nothing was written and link to its Excel file", () => {
    const { $ } = renderPage();

    expect($("#latest-outcome.govuk-notification-banner--success")).toHaveLength(1);
    expect($("#latest-outcome .govuk-notification-banner__heading").text()).toBe(en.outcome.dryRunCompleteTitle);
    expect($("#outcome-counts li").first().text()).toBe("Added: 280");
    expect($("#latest-outcome").text()).toContain(en.outcome.nothingWritten);
    expect($(`#latest-outcome a[href="${DOWNLOAD_HREF}"]`).text()).toBe(en.outcome.download);
    expect($("#blocked-warning")).toHaveLength(0);
  });

  it("should not say nothing was written after a migration", () => {
    const { $ } = renderPage({ outcome: buildOutcome({ kind: "migration", title: en.outcome.migrationCompleteTitle }) });

    expect($("#latest-outcome .govuk-notification-banner__heading").text()).toBe(en.outcome.migrationCompleteTitle);
    expect($("#latest-outcome").text()).not.toContain(en.outcome.nothingWritten);
  });

  it("should show a failed run's reason in a non-success banner", () => {
    const { $ } = renderPage({
      outcome: { kind: "failed", title: en.outcome.failedTitle, reason: en.failureReasons.timeout, downloadHref: null },
      startMigrationHref: null
    });

    expect($("#latest-outcome.govuk-notification-banner--success")).toHaveLength(0);
    expect($("#latest-outcome").text()).toContain(en.failureReasons.timeout);
    expect($("#latest-outcome a")).toHaveLength(0);
    expect($("#outcome-counts")).toHaveLength(0);
  });

  it("should tell the admin to refresh while a run is in progress", () => {
    const { $ } = renderPage({ outcome: { kind: "inProgress", title: en.outcome.inProgressTitle }, startMigrationHref: null });

    expect($("#latest-outcome").text()).toContain(en.outcome.inProgressText);
  });

  it("should render no banner when there are no runs", () => {
    const { $ } = renderPage({ outcome: null, startMigrationHref: null, runs: [] });

    expect($("#latest-outcome")).toHaveLength(0);
    expect($("#run-history")).toHaveLength(0);
    expect($("#no-runs").text()).toBe(en.history.noRuns);
  });

  it("should warn when the dry run found blocking problems", () => {
    const { $ } = renderPage({ outcome: buildOutcome({ isBlocked: true, blockingIssueCount: 2 }), startMigrationHref: null });

    expect($("#blocked-warning .govuk-warning-text__text").text()).toContain(en.outcome.blocked);
  });

  it("should offer Dry run in a form and Start migration as a secondary link when a usable dry run exists", () => {
    const { $ } = renderPage();

    expect($('form[method="post"] button#dry-run').text().trim()).toBe(en.dryRunButton);
    expect($("#start-migration.govuk-button--secondary").attr("href")).toBe("/migration-locations-confirm?dryRunId=run-1");
    expect($("#dry-run-first")).toHaveLength(0);
  });

  it("should ask for a dry run first when there is no usable dry run", () => {
    const { $ } = renderPage({ startMigrationHref: null });

    expect($("#start-migration")).toHaveLength(0);
    expect($("#dry-run-first").text().trim()).toBe(en.dryRunFirst);
  });

  it("should render the error summary before the heading", () => {
    const { $ } = renderPage({ errors: [{ text: en.failureReasons.alreadyRunning, href: "#dry-run" }] });

    assertErrorSummary($, [en.failureReasons.alreadyRunning]);
    expect($(".govuk-error-summary").nextAll("h1")).toHaveLength(1);
    expect($('.govuk-error-summary a[href="#dry-run"]')).toHaveLength(1);
    expect($("title").text().trim()).toMatch(new RegExp(`^${en.errorPrefix} ${en.pageTitle} - `));
  });

  it("should not prefix the page title when there are no errors", () => {
    const { $ } = renderPage();

    expect($("title").text().trim()).toMatch(new RegExp(`^${en.pageTitle} - `));
  });

  it("should let a long Run by email break only after @, dots and underscores, and escape it", () => {
    const { $ } = renderPage({ runs: [buildRun({ runBy: "<b>CaTH_Test_Admin@devl.justice.gov.uk" })] });

    const runBy = $("#run-history tbody tr").eq(0).children().eq(COLUMN.runBy);
    expect(runBy.text().trim()).toBe("<b>CaTH_Test_Admin@devl.justice.gov.uk");
    expect(runBy.find("b")).toHaveLength(0);
    expect(runBy.find("wbr")).toHaveLength(6);
  });

  it("should render the run history table with a caption, tags, numeric counts and a described download link", () => {
    const { $ } = renderPage({
      runs: [
        buildRun(),
        buildRun({ isDryRun: false, statusText: en.statuses.FAILED, statusClass: "govuk-tag--red", reason: en.failureReasons.planChanged, downloadHref: null })
      ]
    });

    expect($("#run-history caption").text().trim()).toBe(en.history.caption);
    expect($("#run-history thead th")).toHaveLength(11);
    const rows = $("#run-history tbody tr");
    expect(rows).toHaveLength(2);

    const first = rows.eq(0).children();
    expect(first.eq(COLUMN.started).text().trim()).toBe("3 December 2026 at 10:05");
    expect(first.eq(COLUMN.runBy).text().trim()).toBe("admin@example.com");
    expect(first.eq(COLUMN.runBy).find("wbr")).toHaveLength(2);
    expect(first.eq(COLUMN.type).find(".govuk-tag--grey").text().trim()).toBe(en.history.dryRun);
    expect(first.eq(COLUMN.status).find(".govuk-tag--green").text().trim()).toBe(en.statuses.COMPLETED);
    expect(first.eq(COLUMN.added).hasClass("govuk-table__cell--numeric")).toBe(true);
    expect(first.eq(COLUMN.added).text().trim()).toBe("280");
    expect(first.eq(COLUMN.file).find(`a[href="${DOWNLOAD_HREF}"]`)).toHaveLength(1);
    expect(first.eq(COLUMN.file).find(".govuk-visually-hidden").text()).toBe(` ${en.history.downloadContext} 3 December 2026 at 10:05`);

    const second = rows.eq(1).children();
    expect(second.eq(COLUMN.type).text().trim()).toBe(en.history.migration);
    expect(second.eq(COLUMN.status).find(".govuk-tag--red").text().trim()).toBe(en.statuses.FAILED);
    expect(second.eq(COLUMN.status).text()).toContain(en.failureReasons.planChanged);
    expect(second.eq(COLUMN.file).text().trim()).toBe(en.history.noFile);
  });

  it("should list locations that were not removed only when there are some", () => {
    const withRows = renderPage({ notRemoved: [{ locationId: "7", name: "In Use Court", reason: "Used by 3 publications" }] }).$;
    const without = renderPage().$;

    expect(withRows("#not-removed caption").text().trim()).toBe(en.notRemoved.caption);
    expect(
      withRows("#not-removed tbody td")
        .map((_i, cell) => withRows(cell).text().trim())
        .get()
    ).toEqual(["7", "In Use Court", "Used by 3 publications"]);
    expect(without("#not-removed")).toHaveLength(0);
  });

  it("should render Welsh content and keep the language on the back link", () => {
    const { $ } = renderPage({}, cy);

    expect($("h1").text()).toBe(cy.pageTitle);
    expect($('a.govuk-back-link[href="/migration?lng=cy"]').text()).toBe(cy.back);
    expect($("#run-history caption").text().trim()).toBe(cy.history.caption);
    expect($("#latest-outcome").text()).toContain(cy.outcome.nothingWritten);
  });

  it("should have the same keys in English and Welsh, with every Welsh value awaiting translation", () => {
    const keysOf = (value: object): string[] =>
      Object.entries(value).flatMap(([key, nested]) => (typeof nested === "object" ? keysOf(nested).map((child) => `${key}.${child}`) : [key]));
    const valuesOf = (value: object): string[] => Object.values(value).flatMap((nested) => (typeof nested === "object" ? valuesOf(nested) : [nested]));

    expect(keysOf(cy).sort()).toEqual(keysOf(en).sort());
    expect(valuesOf(cy).every((value) => value.startsWith("[WELSH TRANSLATION REQUIRED: '"))).toBe(true);
  });
});
