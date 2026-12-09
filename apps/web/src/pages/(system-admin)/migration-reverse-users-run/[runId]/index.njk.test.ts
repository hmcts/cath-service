import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrationCy, migrationEn } from "@hmcts/migration";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-reverse-users-run/[runId]/index.njk";
const TALLY_HEADER = { recordType: 0, sourceTotal: 1, migrated: 2, skipped: 3, failed: 4 };
const FAILURE_COLUMN = { userId: 0, recordType: 1, searchType: 2, searchValue: 3, detail: 4 };
const AI_USER_ID = "a1000000-0000-4000-8000-000000000001";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([
    path.join(__dirname, "../../../"),
    path.join(__dirname, "../../../../../../../libs/web-core/src/views"),
    path.join(__dirname, "../../../../../../../libs/migration/src/templates/views")
  ]);
});

function buildRun(overrides = {}) {
  return {
    runId: "run-1",
    modeText: "Migration",
    isDryRun: false,
    isInProgress: false,
    statusTag: { text: "Completed with errors", classes: "govuk-tag--orange" },
    tallies: [
      { recordType: "User", sourceTotal: 5, migrated: 2, skipped: 3, failed: 0 },
      { recordType: "Subscription", sourceTotal: 9, migrated: 3, skipped: 4, failed: 2 }
    ],
    skipReasons: [],
    ...overrides
  };
}

function buildRow(overrides = {}) {
  return {
    ogUserId: AI_USER_ID,
    recordType: "Subscription",
    searchType: "CASE_NUMBER",
    searchValue: "E2E-REJECT-1",
    reason: "",
    detail: "HTTP 400",
    ...overrides
  };
}

function buildSection(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  const label = (overrides.label as string) ?? migrationEn.reverseUsers.failureReasons.REJECTED_BY_OG_CATH;
  return {
    id: "failures-rejected-by-og-cath",
    reason: "REJECTED_BY_OG_CATH",
    label,
    summary: locale.sectionSummary(1),
    caption: locale.sectionCaption(label),
    isExpanded: false,
    hasDetail: true,
    rows: [buildRow()],
    csvHref: "/migration-reverse-users-run/run-1/failures?reason=REJECTED_BY_OG_CATH",
    csvHiddenText: locale.downloadSectionCsvHidden(label),
    pagination: undefined,
    ...overrides
  };
}

function renderPage(overrides = {}, locale: typeof en | typeof cy = en) {
  const m = locale === cy ? migrationCy : migrationEn;
  return render(env, TEMPLATE, {
    ...locale,
    lngParam: locale === cy ? "?lng=cy" : "",
    run: buildRun(),
    detailRows: [{ key: { text: locale.details.recordsSelected }, value: { text: "All records" } }],
    failureSections: [buildSection({}, locale)],
    failureHeadings: { ...m.csvHeadings, ogUserId: m.reverseUsers.userIdHeading },
    totalFailures: 1,
    csvHref: "/migration-reverse-users-run/run-1/failures",
    refreshHref: "/migration-reverse-users-run/run-1",
    ...overrides
  });
}

describe("migration-reverse-users-run template", () => {
  it("should render the heading, status, details and a back link to the reverse users page", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.pageTitle);
    expect($("#run-status .govuk-tag--orange").text().trim()).toBe("Completed with errors");
    expect($("#run-status .govuk-tag--grey")).toHaveLength(0);
    expect($("#run-details").text()).toContain("Records selected");
    expect($('a.govuk-back-link[href="/migration-reverse-users"]').text()).toBe(en.back);
  });

  it("should tag a dry run, head the tallies Selected in AI CaTH and Would migrate, and show the stop reason", () => {
    const { $ } = renderPage({ run: buildRun({ isDryRun: true, modeText: "Dry run", reasonText: "Stopped: too many failures" }) });

    expect($("#run-status .govuk-tag--grey").text().trim()).toBe("Dry run");
    const headers = $("#run-tallies thead th");
    expect(headers.eq(TALLY_HEADER.sourceTotal).text()).toBe("Selected in AI CaTH");
    expect(headers.eq(TALLY_HEADER.migrated).text()).toBe(en.tallies.wouldMigrate);
    expect($("#run-reason").text()).toBe("Stopped: too many failures");
  });

  it("should offer a Refresh link, and no meta refresh, while the run is in progress", () => {
    const { $ } = renderPage({ run: buildRun({ isInProgress: true }) });

    expect($('a#refresh-link[href="/migration-reverse-users-run/run-1"]').text()).toBe(en.refreshLink);
    expect($('meta[http-equiv="refresh"]')).toHaveLength(0);
  });

  it("should list why records were skipped", () => {
    const { $ } = renderPage({
      run: buildRun({ skipReasons: [{ reason: migrationEn.reverseUsers.skipReasons.ADMIN_ACCOUNT, users: 1, subscriptions: 1 }] })
    });

    expect($("#run-skip-reasons tbody tr")).toHaveLength(1);
    expect($("#run-skip-reasons tbody th").text()).toBe("Admin account (created by OG CaTH at sign-in)");
  });

  it("should leave out the skip table when nothing was skipped", () => {
    const { $ } = renderPage();

    expect($("#run-skip-reasons")).toHaveLength(0);
  });

  it("should show a failures accordion section per reason, headed AI CaTH user ID, with a Detail column when there is one", () => {
    const { $ } = renderPage();

    expect($("#run-failures span#failures-rejected-by-og-cath").text()).toBe("OG CaTH rejected the record");
    const table = $("#failures-rejected-by-og-cath-table");
    expect(
      table
        .find("thead th")
        .map((_, cell) => $(cell).text())
        .get()
    ).toEqual(["AI CaTH user ID", "Record type", "Search type", "Search value", "Detail"]);
    expect(table.find("tbody td").eq(FAILURE_COLUMN.userId).text()).toBe(AI_USER_ID);
    expect(table.find("tbody td").eq(FAILURE_COLUMN.detail).text()).toBe("HTTP 400");
    expect($('a#download-csv[href="/migration-reverse-users-run/run-1/failures"]').text()).toBe(en.downloadAllCsv);
    expect($('a#failures-rejected-by-og-cath-csv[href="/migration-reverse-users-run/run-1/failures?reason=REJECTED_BY_OG_CATH"]')).toHaveLength(1);
  });

  it("should leave out the Detail column for a reason with no detail", () => {
    const { $ } = renderPage({
      failureSections: [buildSection({ id: "failures-unmapped-search-type", hasDetail: false, rows: [buildRow({ searchType: "CASE_ID", detail: "" })] })]
    });

    expect($("#failures-unmapped-search-type-table thead th")).toHaveLength(4);
    expect($("#failures-unmapped-search-type-table tbody td")).toHaveLength(4);
  });

  it("should page a section with more than 50 failures", () => {
    const { $ } = renderPage({
      totalFailures: 120,
      failureSections: [
        buildSection({
          isExpanded: true,
          pagination: {
            landmarkLabel: "Pages of failed records: OG CaTH rejected the record",
            next: { href: "/migration-reverse-users-run/run-1?reason=REJECTED_BY_OG_CATH&page=2#failures-rejected-by-og-cath", labelText: "Next" },
            items: [
              { number: 1, href: "/p1", current: true },
              { number: 2, href: "/p2", current: false },
              { number: 3, href: "/p3", current: false }
            ]
          }
        })
      ]
    });

    expect($("#run-failures nav.govuk-pagination .govuk-pagination__item")).toHaveLength(3);
    expect($("#run-failures .govuk-pagination__next a").attr("href")).toContain("page=2");
  });

  it("should say no records failed when there are none", () => {
    const { $ } = renderPage({ totalFailures: 0, failureSections: [] });

    expect($("#no-failures").text()).toContain(en.noFailures);
    expect($("#run-failures")).toHaveLength(0);
  });

  it("should render Welsh content and keep the language on the back link", () => {
    const { $ } = renderPage({ lngParam: "?lng=cy" }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($("#run-tallies thead th").eq(TALLY_HEADER.sourceTotal).text()).toBe(cy.tallies.sourceTotal);
    expect($("#failures-rejected-by-og-cath-table thead th").first().text()).toBe(migrationCy.reverseUsers.userIdHeading);
    expect($('a.govuk-back-link[href="/migration-reverse-users?lng=cy"]').text()).toBe(cy.back);
  });

  it("should offer the users Excel download with its hint when there is one, and leave it out otherwise", () => {
    const withExcel = renderPage({ hasUsersExcel: true, usersHint: en.dryRunUsersHint, usersExcelHref: "/migration-reverse-users-run/run-1/users" }).$;
    const withoutExcel = renderPage({ hasUsersExcel: false }).$;

    expect(withExcel("#run-users-heading").text()).toBe(en.usersHeading);
    expect(withExcel("#run-users-hint").text()).toBe(en.dryRunUsersHint);
    expect(withExcel("#download-users-excel").attr("href")).toBe("/migration-reverse-users-run/run-1/users");
    expect(withExcel("#download-users-excel").text()).toBe(en.downloadUsersExcel);
    expect(withoutExcel("#download-users-excel")).toHaveLength(0);
    expect(withoutExcel("#run-users-heading")).toHaveLength(0);
  });

  it("should offer Start migration, posting to the run page, only when the dry run can start one", () => {
    const startable = renderPage({ canStartMigration: true, startMigrationAction: "/migration-reverse-users-run/run-1" }).$;
    const notStartable = renderPage({ canStartMigration: false }).$;

    expect(startable("#start-migration-form").attr("action")).toBe("/migration-reverse-users-run/run-1");
    expect(startable("#start-migration-form").attr("method")).toBe("post");
    expect(startable("#start-migration-hint").text()).toBe(en.startMigrationHint);
    expect(startable("#start-migration").text().trim()).toBe(en.startMigrationButton);
    expect(notStartable("#start-migration-form")).toHaveLength(0);
  });

  it("should render the Excel and Start migration content in Welsh", () => {
    const { $ } = renderPage({ canStartMigration: true, hasUsersExcel: true, usersHint: cy.usersHint }, cy);

    expect($("#start-migration").text().trim()).toBe(cy.startMigrationButton);
    expect($("#download-users-excel").text()).toBe(cy.downloadUsersExcel);
    expect($("#run-users-hint").text()).toBe(cy.usersHint);
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
  });
});
