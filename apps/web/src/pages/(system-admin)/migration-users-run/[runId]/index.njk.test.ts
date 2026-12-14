import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrationCy, migrationEn, toUserRunView } from "@hmcts/migration";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type { CheerioAPI } from "cheerio";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-users-run/[runId]/index.njk";
const TALLY_COLUMN = { sourceTotal: 0, migrated: 1, skipped: 2, failed: 3 };
const FAILURE_COLUMN = { ogUserId: 0, recordType: 1, searchType: 2, searchValue: 3, detail: 4 };
const SKIP_COLUMN = { users: 0, subscriptions: 1 };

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

function buildRow(overrides = {}) {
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

function buildSection(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  const label = (overrides.label as string) ?? migrationEn.failureReasons.LOCATION_NOT_FOUND;
  const id = (overrides.id as string) ?? "failures-location-not-found";
  return {
    id,
    reason: "LOCATION_NOT_FOUND",
    label,
    summary: locale.sectionSummary(1),
    caption: locale.sectionCaption(label),
    isExpanded: false,
    hasDetail: false,
    rows: [buildRow()],
    csvHref: `/migration-users-run/run-1/failures?reason=LOCATION_NOT_FOUND`,
    csvHiddenText: locale.downloadSectionCsvHidden(label),
    pagination: undefined,
    ...overrides
  };
}

function roleSection(overrides = {}, locale: typeof en | typeof cy = en) {
  return buildSection(
    {
      id: "failures-unmapped-role",
      reason: "UNMAPPED_ROLE",
      label: migrationEn.failureReasons.UNMAPPED_ROLE,
      hasDetail: true,
      rows: [buildRow({ ogUserId: "pip-5", recordType: "User", searchType: "", searchValue: "", detail: "role INTERNAL_SUPER_ADMIN_CTSC" })],
      csvHref: "/migration-users-run/run-1/failures?reason=UNMAPPED_ROLE",
      ...overrides
    },
    locale
  );
}

function renderPage(overrides = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    lngParam: locale === cy ? "?lng=cy" : "",
    run: buildRun(),
    detailRows: [{ key: { text: locale.details.startedBy }, value: { text: "admin@example.com" } }],
    failureSections: [buildSection({}, locale)],
    failureHeadings: (locale === cy ? migrationCy : migrationEn).csvHeadings,
    totalFailures: 1,
    csvHref: "/migration-users-run/run-1/failures",
    refreshHref: "/migration-users-run/run-1",
    ...overrides
  });
}

function sectionHeadings($: CheerioAPI) {
  return $("#run-failures .govuk-accordion__section-button")
    .map((_, heading) => $(heading).text().trim())
    .get();
}

function columnHeadings($: CheerioAPI, sectionId: string) {
  return $(`#${sectionId}-table thead th`)
    .map((_, cell) => $(cell).text().trim())
    .get();
}

function sectionOf($: CheerioAPI, sectionId: string) {
  return $(`#${sectionId}`).closest(".govuk-accordion__section");
}

const PAGINATION = {
  landmarkLabel: "Pages of failed records: Location does not exist in AI CaTH",
  next: { href: "/migration-users-run/run-1?reason=LOCATION_NOT_FOUND&page=2#failures-location-not-found", labelText: en.paginationLabels.next },
  items: [
    { number: 1, href: "/migration-users-run/run-1?reason=LOCATION_NOT_FOUND&page=1#failures-location-not-found", current: true },
    { number: 2, href: "/migration-users-run/run-1?reason=LOCATION_NOT_FOUND&page=2#failures-location-not-found", current: false }
  ]
};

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

  describe("failed records", () => {
    it("should show the count and a link to download every failure above the accordion", () => {
      const { $ } = renderPage({ failureSections: [roleSection(), buildSection({ summary: en.sectionSummary(2) })], totalFailures: 3 });

      expect($("main").text()).toContain(en.failuresCount(3));
      expect($('#download-csv[href="/migration-users-run/run-1/failures"]').text().trim()).toBe(en.downloadAllCsv);
      expect($("#download-csv").attr("download")).toBeDefined();
      expect($("#download-csv").closest("p").nextAll("#run-failures")).toHaveLength(1);
      expect($("#run-failures").prevAll("h2").first().text()).toBe(en.failuresHeading);
    });

    it("should show an accordion section per reason, in the order given, headed by its label with its count", () => {
      const { $ } = renderPage({ failureSections: [roleSection(), buildSection({ summary: en.sectionSummary(2) })], totalFailures: 3 });

      expect($("#run-failures.govuk-accordion")).toHaveLength(1);
      expect($("#run-failures .govuk-accordion__section")).toHaveLength(2);
      expect(sectionHeadings($)).toEqual([migrationEn.failureReasons.UNMAPPED_ROLE, migrationEn.failureReasons.LOCATION_NOT_FOUND]);
      expect($("#run-failures h3.govuk-accordion__section-heading")).toHaveLength(2);
      expect(
        $("#run-failures .govuk-accordion__section-summary")
          .map((_, summary) => $(summary).text().trim())
          .get()
      ).toEqual(["1 record", "2 records"]);
    });

    it("should not remember which sections were open, so paging decides", () => {
      const { $ } = renderPage();

      expect($("#run-failures").attr("data-remember-expanded")).toBe("false");
    });

    it("should give each section heading the ID its page links jump to", () => {
      const { $ } = renderPage({ failureSections: [roleSection(), buildSection()] });

      expect($("#run-failures .govuk-accordion__section-button #failures-unmapped-role").text()).toBe(migrationEn.failureReasons.UNMAPPED_ROLE);
      expect($("#run-failures .govuk-accordion__section-button #failures-location-not-found")).toHaveLength(1);
    });

    it("should list a section's failures without a Reason column, with a hidden caption naming the reason", () => {
      const { $ } = renderPage();

      expect(columnHeadings($, "failures-location-not-found")).toEqual(["OG CaTH user ID", "Record type", "Search type", "Search value"]);
      expect($("#run-failures thead th").filter((_, cell) => $(cell).text().trim() === migrationEn.csvHeadings.reason)).toHaveLength(0);
      const caption = $("#failures-location-not-found-table caption");
      expect(caption.text().trim()).toBe("Failed records: Location does not exist in AI CaTH");
      expect(caption.hasClass("govuk-visually-hidden")).toBe(true);
      const cells = $("#failures-location-not-found-table tbody tr").first().find("td");
      expect(cells).toHaveLength(4);
      expect(cells.eq(FAILURE_COLUMN.ogUserId).text()).toBe("pip-2");
      expect(cells.eq(FAILURE_COLUMN.searchType).text()).toBe("LOCATION_ID");
      expect(cells.eq(FAILURE_COLUMN.searchValue).text()).toBe("9999");
      expect($("#run-failures").text()).not.toContain("@");
    });

    it("should show the Detail column only in a section with a detail", () => {
      const { $ } = renderPage({ failureSections: [roleSection(), buildSection()], totalFailures: 2 });

      expect(columnHeadings($, "failures-unmapped-role")).toEqual(["OG CaTH user ID", "Record type", "Search type", "Search value", "Detail"]);
      const roleCells = $("#failures-unmapped-role-table tbody tr").first().find("td");
      expect(roleCells).toHaveLength(5);
      expect(roleCells.eq(FAILURE_COLUMN.detail).text()).toBe("role INTERNAL_SUPER_ADMIN_CTSC");
      expect(columnHeadings($, "failures-location-not-found")).not.toContain("Detail");
      expect($("#failures-location-not-found-table tbody tr").first().find("td")).toHaveLength(4);
    });

    it("should keep the Detail column on a row with no detail in a section that has one", () => {
      const { $ } = renderPage({
        failureSections: [roleSection({ rows: [buildRow({ ogUserId: "pip-5", detail: "role X" }), buildRow({ ogUserId: "pip-6", detail: "" })] })]
      });

      const rows = $("#failures-unmapped-role-table tbody tr");
      expect(rows).toHaveLength(2);
      expect(rows.eq(1).find("td")).toHaveLength(5);
      expect(rows.eq(1).find("td").eq(FAILURE_COLUMN.detail).text()).toBe("");
    });

    it("should link each section to a CSV of its failures, naming the reason for screen readers", () => {
      const { $ } = renderPage({ failureSections: [roleSection(), buildSection()] });

      const link = $("#failures-location-not-found-csv");
      expect(link.attr("href")).toBe("/migration-users-run/run-1/failures?reason=LOCATION_NOT_FOUND");
      expect(link.attr("download")).toBeDefined();
      expect(link.text().trim()).toBe(`${en.downloadSectionCsv}: Location does not exist in AI CaTH`);
      expect(link.find(".govuk-visually-hidden").text()).toBe(": Location does not exist in AI CaTH");
      expect(sectionOf($, "failures-location-not-found").find("#failures-location-not-found-csv")).toHaveLength(1);
      expect($("#failures-unmapped-role-csv").attr("href")).toBe("/migration-users-run/run-1/failures?reason=UNMAPPED_ROLE");
    });

    it("should expand only the requested section", () => {
      const { $ } = renderPage({ failureSections: [roleSection(), buildSection({ isExpanded: true })] });

      expect($("#run-failures .govuk-accordion__section--expanded")).toHaveLength(1);
      expect(sectionOf($, "failures-location-not-found").hasClass("govuk-accordion__section--expanded")).toBe(true);
      expect(sectionOf($, "failures-unmapped-role").hasClass("govuk-accordion__section--expanded")).toBe(false);
    });

    it("should collapse every section when none was requested", () => {
      const { $ } = renderPage({ failureSections: [roleSection(), buildSection()] });

      expect($("#run-failures .govuk-accordion__section--expanded")).toHaveLength(0);
    });

    it("should page only inside a section with more than one page of failures", () => {
      const { $ } = renderPage({
        failureSections: [roleSection(), buildSection({ summary: en.sectionSummary(60), pagination: PAGINATION })],
        totalFailures: 61
      });

      expect($(".govuk-pagination")).toHaveLength(1);
      const pagination = sectionOf($, "failures-location-not-found").find(".govuk-pagination");
      expect(pagination).toHaveLength(1);
      expect(pagination.attr("aria-label")).toBe(PAGINATION.landmarkLabel);
      expect(pagination.find(".govuk-pagination__next a").attr("href")).toBe(
        "/migration-users-run/run-1?reason=LOCATION_NOT_FOUND&page=2#failures-location-not-found"
      );
      expect(sectionOf($, "failures-unmapped-role").find(".govuk-pagination")).toHaveLength(0);
    });

    it("should not page a single page of failures", () => {
      const { $ } = renderPage();

      expect($(".govuk-pagination")).toHaveLength(0);
    });

    it("should say no records failed and offer no accordion or CSV when there are none", () => {
      const { $ } = renderPage({ failureSections: [], totalFailures: 0 });

      expect($("#no-failures").text()).toContain(en.noFailures);
      expect($("#run-failures")).toHaveLength(0);
      expect($("#download-csv")).toHaveLength(0);
      expect($("main").text()).not.toContain(en.downloadSectionCsv);
    });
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
    const welshLabel = migrationCy.failureReasons.UNMAPPED_ROLE;
    const { $ } = renderPage({ failureSections: [roleSection({ label: welshLabel, rows: [buildRow({ detail: "role X" })] }, cy)], totalFailures: 1 }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($('a.govuk-back-link[href="/migration-users?lng=cy"]').text()).toBe(cy.back);
    expect($("#download-csv").text().trim()).toBe(cy.downloadAllCsv);
    expect(sectionHeadings($)).toEqual([welshLabel]);
    expect($("#run-failures .govuk-accordion__section-summary").text().trim()).toBe(cy.sectionSummary(1));
    expect(columnHeadings($, "failures-unmapped-role")).toEqual([
      migrationCy.csvHeadings.ogUserId,
      migrationCy.csvHeadings.recordType,
      migrationCy.csvHeadings.searchType,
      migrationCy.csvHeadings.searchValue,
      migrationCy.csvHeadings.detail
    ]);
    expect($("#failures-unmapped-role-table caption").text().trim()).toBe(cy.sectionCaption(welshLabel));
    expect($("#failures-unmapped-role-csv").text()).toContain(cy.downloadSectionCsv);
    expect($("#run-failures").attr("data-i18n.show-all-sections")).toBe(cy.accordion.showAllSections);
    expect($("#run-failures").attr("data-i18n.hide-section")).toBe(cy.accordion.hideSection);
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    expect(Object.keys(en.accordion).sort()).toEqual(Object.keys(cy.accordion).sort());
    expect(Object.keys(en.userChanges).sort()).toEqual(Object.keys(cy.userChanges).sort());
  });

  describe("changes to existing users", () => {
    const ROWS = [
      [{ text: en.userChanges.usersChanged }, { text: "2", format: "numeric" }],
      [{ text: en.userChanges.subscriptionsRemoved }, { text: "4", format: "numeric" }]
    ];

    it("should show each change and its count under the heading", () => {
      const { $ } = renderPage({ hasUserChanges: true, userChangesHeading: en.userChanges.dryRunHeading, userChangeRows: ROWS });

      expect($("#run-user-changes-heading").text()).toBe(en.userChanges.dryRunHeading);
      expect($("#run-user-changes-hint").text()).toBe(en.userChanges.hint);
      expect($("#run-user-changes caption").text().trim()).toBe(en.userChanges.dryRunHeading);
      expect(
        $("#run-user-changes thead th")
          .map((_, cell) => $(cell).text().trim())
          .get()
      ).toEqual([en.userChanges.change, en.userChanges.count]);
      expect($("#run-user-changes tbody tr")).toHaveLength(2);
      expect($("#run-user-changes tbody tr").eq(1).find("th").text().trim()).toBe(en.userChanges.subscriptionsRemoved);
      expect($("#run-user-changes tbody tr").eq(1).find("td").text().trim()).toBe("4");
    });

    it("should not show the changes when the run recorded no users", () => {
      const { $ } = renderPage({ hasUserChanges: false });

      expect($("#run-user-changes-heading")).toHaveLength(0);
      expect($("#run-user-changes")).toHaveLength(0);
    });

    it("should show the changes in Welsh", () => {
      const { $ } = renderPage({ hasUserChanges: true, userChangesHeading: cy.userChanges.heading, userChangeRows: [] }, cy);

      expect($("#run-user-changes-heading").text()).toBe(cy.userChanges.heading);
      expect($("#run-user-changes-hint").text()).toBe(cy.userChanges.hint);
    });
  });

  describe("users Excel", () => {
    it("should link to the users Excel under its heading, before the failed records", () => {
      const { $ } = renderPage({ hasUsersExcel: true, usersExcelHref: "/migration-users-run/run-1/users" });

      expect($("#run-users-heading").text()).toBe(en.usersHeading);
      expect($("#run-users-heading").next("p").text()).toBe(en.usersHint);
      expect($('#download-users-excel[href="/migration-users-run/run-1/users"]').text().trim()).toBe(en.downloadUsersExcel);
      expect($("#download-users-excel").attr("download")).toBeDefined();
      expect($("#run-users-heading").nextAll("h2").first().text()).toBe(en.failuresHeading);
    });

    it("should not show the users Excel section when the run has none", () => {
      const { $ } = renderPage({ hasUsersExcel: false });

      expect($("#run-users-heading")).toHaveLength(0);
      expect($("#download-users-excel")).toHaveLength(0);
    });

    it("should show the users Excel section in Welsh", () => {
      const { $ } = renderPage({ hasUsersExcel: true, usersExcelHref: "/migration-users-run/run-1/users?lng=cy" }, cy);

      expect($("#run-users-heading").text()).toBe(cy.usersHeading);
      expect($("#download-users-excel").text().trim()).toBe(cy.downloadUsersExcel);
    });
  });

  describe("start migration", () => {
    it("should show a form posting to the run with the start migration button for a migratable dry run", () => {
      const { $ } = renderPage({ run: buildRun({ isDryRun: true, canStartMigration: true }), startMigrationAction: "/migration-users-run/run-1" });

      expect($("#start-migration-form").attr("method")).toBe("post");
      expect($("#start-migration-form").attr("action")).toBe("/migration-users-run/run-1");
      expect($("#start-migration-hint").text()).toBe(en.startMigrationHint);
      expect($("#start-migration").text().trim()).toBe(en.startMigrationButton);
      expect($("#start-migration").attr("data-prevent-double-click")).toBe("true");
    });

    it("should not show the start migration button for a run that cannot be migrated", () => {
      const { $ } = renderPage({ run: buildRun({ canStartMigration: false }) });

      expect($("#start-migration-form")).toHaveLength(0);
      expect($("#start-migration")).toHaveLength(0);
    });

    it("should show the start migration button in Welsh", () => {
      const { $ } = renderPage({ run: buildRun({ isDryRun: true, canStartMigration: true }), startMigrationAction: "/migration-users-run/run-1?lng=cy" }, cy);

      expect($("#start-migration").text().trim()).toBe(cy.startMigrationButton);
      expect($("#start-migration-form").attr("action")).toBe("/migration-users-run/run-1?lng=cy");
    });
  });
});
