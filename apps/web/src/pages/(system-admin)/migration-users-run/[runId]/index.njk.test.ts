import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrationCy, migrationEn } from "@hmcts/migration";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-users-run/[runId]/index.njk";
const TALLY_COLUMN = { sourceTotal: 0, migrated: 1, skipped: 2, failed: 3 };
const FAILURE_COLUMN = { ogUserId: 0, recordType: 1, searchType: 2, searchValue: 3, reason: 4, detail: 5 };

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../../"), path.join(__dirname, "../../../../../../../libs/web-core/src/views")]);
});

function buildRun(overrides = {}) {
  return {
    runId: "run-1",
    modeText: "Migration",
    isDryRun: false,
    isInProgress: false,
    statusTag: { text: "Completed with errors", classes: "govuk-tag--orange" },
    tallies: [
      { recordType: "User", sourceTotal: 8, migrated: 6, skipped: 1, failed: 1 },
      { recordType: "Subscription", sourceTotal: 0, migrated: 0, skipped: 0, failed: 0 }
    ],
    ...overrides
  };
}

function buildFailure(overrides = {}) {
  return {
    ogUserId: "pip-2",
    recordType: "Subscription",
    searchType: "LOCATION_ID",
    searchValue: "9999",
    reason: "Location does not exist in AI CaTH",
    detail: "",
    ...overrides
  };
}

function renderPage(overrides = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    lngParam: locale === cy ? "?lng=cy" : "",
    run: buildRun(),
    detailRows: [{ key: { text: locale.details.startedBy }, value: { text: "admin@example.com" } }],
    failures: [buildFailure()],
    failureHeadings: (locale === cy ? migrationCy : migrationEn).csvHeadings,
    totalFailures: 1,
    csvHref: "/migration-users-run/run-1/failures",
    refreshHref: "/migration-users-run/run-1",
    ...overrides
  });
}

describe("migration-users-run template", () => {
  it("should show the status tag, run details and tallies", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.pageTitle);
    expect($("#run-status .govuk-tag--orange").text().trim()).toBe("Completed with errors");
    expect($("#run-status .govuk-tag--grey")).toHaveLength(0);
    expect($("#run-details .govuk-summary-list__value").text()).toContain("admin@example.com");
    const userCells = $("#run-tallies tbody tr").first().find("td");
    expect($("#run-tallies tbody tr").first().find("th").text()).toBe("User");
    expect(userCells.eq(TALLY_COLUMN.sourceTotal).text()).toBe("8");
    expect(userCells.eq(TALLY_COLUMN.migrated).text()).toBe("6");
    expect(userCells.eq(TALLY_COLUMN.failed).text()).toBe("1");
    expect($("#run-tallies tbody tr").eq(1).find("td").eq(TALLY_COLUMN.sourceTotal).text()).toBe("0");
    expect($("#run-tallies thead th").eq(2).text()).toBe(en.tallies.migrated);
    expect($('a.govuk-back-link[href="/migration-users"]')).toHaveLength(1);
  });

  it("should tag a dry run and label its counts as would migrate", () => {
    const { $ } = renderPage({ run: buildRun({ isDryRun: true, modeText: "Dry run" }) });

    expect($("#run-status .govuk-tag--grey").text().trim()).toBe("Dry run");
    expect($("#run-tallies thead th").eq(2).text()).toBe(en.tallies.wouldMigrate);
  });

  it("should show a refresh link, not a meta refresh, while the run is in progress", () => {
    const { $ } = renderPage({
      run: buildRun({
        isInProgress: true,
        statusTag: { text: "In progress", classes: "govuk-tag--blue" },
        tallies: [{ recordType: "User", migrated: 0, skipped: 0, failed: 0 }]
      })
    });

    expect($('#refresh-link[href="/migration-users-run/run-1"]').text()).toBe(en.refreshLink);
    expect($('meta[http-equiv="refresh"]')).toHaveLength(0);
    expect($("#run-tallies tbody td").first().text()).toBe(en.tallies.notCountedYet);
  });

  it("should not show a refresh link for a finished run", () => {
    const { $ } = renderPage();

    expect($("#refresh-link")).toHaveLength(0);
  });

  it("should show why a failed run stopped", () => {
    const { $ } = renderPage({ run: buildRun({ statusTag: { text: "Failed", classes: "govuk-tag--red" }, reasonText: "Interrupted" }) });

    expect($("#run-status .govuk-tag--red")).toHaveLength(1);
    expect($("#run-reason").text()).toBe("Interrupted");
  });

  it("should list failures with no email or name column, with a CSV link", () => {
    const { $ } = renderPage();

    expect(
      $("#run-failures thead th")
        .map((_, cell) => $(cell).text())
        .get()
    ).toEqual(["OG CaTH user ID", "Record type", "Search type", "Search value", "Reason", "Detail"]);
    const cells = $("#run-failures tbody tr").first().find("td");
    expect(cells.eq(FAILURE_COLUMN.ogUserId).text()).toBe("pip-2");
    expect(cells.eq(FAILURE_COLUMN.searchValue).text()).toBe("9999");
    expect(cells.eq(FAILURE_COLUMN.reason).text()).toBe("Location does not exist in AI CaTH");
    expect($('#download-csv[href="/migration-users-run/run-1/failures"]').text()).toBe(en.downloadCsv);
    expect($("main").text()).toContain(en.failuresCount(1));
  });

  it("should say no records failed and offer no CSV when there are none", () => {
    const { $ } = renderPage({ failures: [], totalFailures: 0 });

    expect($("#no-failures").text()).toContain(en.noFailures);
    expect($("#run-failures")).toHaveLength(0);
    expect($("#download-csv")).toHaveLength(0);
  });

  it("should page the failures when there are more than fit on a page", () => {
    const { $ } = renderPage({
      totalFailures: 120,
      pagination: {
        next: { href: "/migration-users-run/run-1?page=2", labelText: en.paginationLabels.next },
        items: [{ number: 1, href: "?page=1", current: true }]
      }
    });

    expect($('.govuk-pagination__next a[href="/migration-users-run/run-1?page=2"]')).toHaveLength(1);
  });

  it("should not page a single page of failures", () => {
    const { $ } = renderPage();

    expect($(".govuk-pagination")).toHaveLength(0);
  });

  it("should render Welsh content", () => {
    const { $ } = renderPage({ lngParam: "?lng=cy" }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($("#run-failures thead th").first().text()).toBe(migrationCy.csvHeadings.ogUserId);
    expect($('a.govuk-back-link[href="/migration-users?lng=cy"]').text()).toBe(cy.back);
  });
});
