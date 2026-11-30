import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrationCy, migrationEn, toUserRunView } from "@hmcts/migration";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-users-run/[runId]/index.njk";
const TALLY_COLUMN = { sourceTotal: 0, migrated: 1, skipped: 2, failed: 3 };
const FAILURE_COLUMN = { ogUserId: 0, recordType: 1, searchType: 2, searchValue: 3, reason: 4, detail: 5 };
const SKIP_COLUMN = { users: 0, subscriptions: 1 };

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
    skipReasons: [],
    ...overrides
  };
}

// The skip reason rows come from the real view model, so these tests cover its order and zero filtering as rendered
function skipReasonsFor(skips: { recordType: string; reason: string; count: number }[], locale: typeof migrationEn | typeof migrationCy = migrationEn) {
  const record = {
    runId: "run-1",
    area: "USERS",
    mode: "MIGRATE",
    options: { scope: "ALL" },
    status: "COMPLETED",
    failureReason: null,
    startedAt: new Date("2026-11-30T10:00:00Z"),
    finishedAt: null,
    startedByEmail: "admin@example.com",
    tallies: [],
    skips
  };
  return toUserRunView(record as unknown as Parameters<typeof toUserRunView>[0], locale).skipReasons;
}

function skip(recordType: string, reason: string, count: number) {
  return { recordType, reason, count };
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
    expect($("#run-status .govuk-tag--orange").hasClass("migration-status-tag")).toBe(true);
    expect($("#run-details").closest(".govuk-grid-column-full")).toHaveLength(1);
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

  describe("why records were skipped", () => {
    it("should not show the table when no record was skipped", () => {
      const { $ } = renderPage({ run: buildRun({ skipReasons: skipReasonsFor([skip("USER", "THIRD_PARTY", 0)]) }) });

      expect($("#run-skip-reasons")).toHaveLength(0);
      expect($("main").text()).not.toContain(en.skipReasonsCaption);
    });

    it("should show the table with its caption and numeric columns below the counts and above the failures", () => {
      const { $ } = renderPage({ run: buildRun({ skipReasons: skipReasonsFor([skip("USER", "THIRD_PARTY", 643), skip("SUBSCRIPTION", "THIRD_PARTY", 5)]) }) });

      expect($("#run-skip-reasons")).toHaveLength(1);
      expect($("#run-skip-reasons caption").text().trim()).toBe(en.skipReasonsCaption);
      expect($("#run-skip-reasons caption").hasClass("govuk-visually-hidden")).toBe(true);
      expect($("h2#run-skip-reasons-heading").text().trim()).toBe(en.skipReasonsCaption);
      expect($("#run-skip-reasons-heading + #run-skip-reasons")).toHaveLength(1);
      expect(
        $("#run-skip-reasons thead th")
          .map((_, cell) => $(cell).text().trim())
          .get()
      ).toEqual(["Reason", "Users", "Subscriptions"]);
      expect($("#run-skip-reasons thead th.govuk-table__header--numeric")).toHaveLength(2);
      expect($("#run-skip-reasons tbody td.govuk-table__cell--numeric")).toHaveLength(2);
      expect($('#run-skip-reasons tbody th[scope="row"]').text().trim()).toBe(migrationEn.skipReasons.THIRD_PARTY);
      expect($("#run-tallies ~ #run-skip-reasons")).toHaveLength(1);
      expect($("#run-skip-reasons ~ h2").first().text()).toBe(en.failuresHeading);
    });

    it("should list the reasons in a fixed order and leave out a reason with nothing skipped", () => {
      const { $ } = renderPage({
        run: buildRun({
          skipReasons: skipReasonsFor([
            skip("SUBSCRIPTION", "USER_NOT_MIGRATED", 2),
            skip("SUBSCRIPTION", "NON_EMAIL_CHANNEL", 4),
            skip("SUBSCRIPTION", "ALREADY_IN_AI_CATH", 30),
            skip("USER", "ALREADY_IN_AI_CATH", 2),
            skip("USER", "THIRD_PARTY", 643),
            skip("SUBSCRIPTION", "THIRD_PARTY", 5),
            skip("SUBSCRIPTION", "DUPLICATE_IN_OG_CATH", 0)
          ])
        })
      });

      expect(
        $("#run-skip-reasons tbody tr th")
          .map((_, cell) => $(cell).text().trim())
          .get()
      ).toEqual(["Third-party account (not migrated, managed separately)", "Already in AI CaTH", "Non-email channel (API_COURTEL)", "User was not migrated"]);
      expect($("#run-skip-reasons tbody").text()).not.toContain(migrationEn.skipReasons.DUPLICATE_IN_OG_CATH);
    });

    it("should show a zero, not a dash, in the other column", () => {
      const { $ } = renderPage({ run: buildRun({ skipReasons: skipReasonsFor([skip("SUBSCRIPTION", "NON_EMAIL_CHANNEL", 4)]) }) });

      const cells = $("#run-skip-reasons tbody tr").first().find("td");
      expect(cells.eq(SKIP_COLUMN.users).text().trim()).toBe("0");
      expect(cells.eq(SKIP_COLUMN.subscriptions).text().trim()).toBe("4");
    });

    it("should render the skip reasons in Welsh", () => {
      const { $ } = renderPage({ lngParam: "?lng=cy", run: buildRun({ skipReasons: skipReasonsFor([skip("USER", "THIRD_PARTY", 1)], migrationCy) }) }, cy);

      expect($("#run-skip-reasons caption").text().trim()).toBe(cy.skipReasonsCaption);
      expect($("#run-skip-reasons thead th").first().text().trim()).toBe(cy.skipReasonHeadings.reason);
      expect($("#run-skip-reasons tbody th").text().trim()).toBe(migrationCy.skipReasons.THIRD_PARTY);
    });

    it("should have the same skip reason keys in English and Welsh", () => {
      expect(Object.keys(en.skipReasonHeadings).sort()).toEqual(Object.keys(cy.skipReasonHeadings).sort());
      expect(Object.keys(migrationEn.skipReasons).sort()).toEqual(Object.keys(migrationCy.skipReasons).sort());
      expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    });
  });

  it("should render Welsh content", () => {
    const { $ } = renderPage({ lngParam: "?lng=cy" }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($("#run-failures thead th").first().text()).toBe(migrationCy.csvHeadings.ogUserId);
    expect($('a.govuk-back-link[href="/migration-users?lng=cy"]').text()).toBe(cy.back);
  });
});
