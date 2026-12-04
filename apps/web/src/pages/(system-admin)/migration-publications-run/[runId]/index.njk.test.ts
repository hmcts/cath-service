import path from "node:path";
import { fileURLToPath } from "node:url";
import { publicationMigrationCy, publicationMigrationEn } from "@hmcts/migration";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-publications-run/[runId]/index.njk";
const FAILURE_COLUMN = { artefactId: 0, recordType: 1, fileName: 2, detail: 3 };
const NOTE_COLUMN = { artefactId: 0, detail: 1 };
const RUN_HREF = "/migration-publications-run/run-1";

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
      { recordType: "Artefact", sourceTotal: 14, migrated: 5, skipped: 0, failed: 9 },
      { recordType: "File", sourceTotal: undefined, migrated: 8, skipped: 10, failed: 1 }
    ],
    skipReasons: [],
    ...overrides
  };
}

function buildSection(overrides = {}) {
  return {
    id: "failures-file-missing",
    reason: "FILE_MISSING",
    label: "File is missing in OG CaTH",
    summary: "1 record",
    caption: "Failed records: File is missing in OG CaTH",
    isExpanded: false,
    hasDetail: false,
    rows: [{ artefactId: "a-2", recordType: "File", fileName: "a-2.pdf", reason: "File is missing in OG CaTH", detail: "" }],
    csvHref: "/migration-publications-run/run-1/failures?reason=FILE_MISSING",
    csvHiddenText: ": File is missing in OG CaTH",
    ...overrides
  };
}

function buildNoteSection(overrides = {}) {
  return {
    id: "not-migrated-no-match-location",
    reason: "NO_MATCH_LOCATION",
    label: "OG CaTH could not match the publication to a court",
    summary: "1 record",
    caption: "Not migrated: OG CaTH could not match the publication to a court",
    isExpanded: false,
    hasDetail: true,
    rows: [{ artefactId: "a-6", reason: "OG CaTH could not match the publication to a court", detail: "location NoMatch999" }],
    csvHref: `${RUN_HREF}/notes?kind=NOT_MIGRATED&reason=NO_MATCH_LOCATION`,
    csvHiddenText: ": OG CaTH could not match the publication to a court",
    ...overrides
  };
}

function buildNoteGroup(kind: string, sections: unknown[], countText: string) {
  return { total: sections.length, countText, csvHref: `${RUN_HREF}/notes?kind=${kind}`, sections };
}

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  const p = locale === cy ? publicationMigrationCy : publicationMigrationEn;
  return render(env, TEMPLATE, {
    ...locale,
    lngParam: locale === cy ? "?lng=cy" : "",
    run: buildRun(),
    detailRows: [{ key: { text: locale.details.type }, value: { text: "Migration" } }],
    bytesRows: [{ key: { text: locale.bytes.found }, value: { text: "3.0 KB" } }],
    failureSections: [],
    failureHeadings: p.csvHeadings,
    totalFailures: 0,
    csvHref: "/migration-publications-run/run-1/failures",
    notMigratedGroup: buildNoteGroup("NOT_MIGRATED", [], ""),
    refreshHref: "/migration-publications-run/run-1",
    totalPublications: 0,
    publicationsCountText: "",
    publicationsHref: `${RUN_HREF}/publications`,
    migrateAction: RUN_HREF,
    ...overrides
  });
}

describe("migration-publications-run template", () => {
  it("should show the status tag, details, data copied and artefact and file tallies", () => {
    const { $ } = renderPage();

    expect($("h1").text().trim()).toBe(en.pageTitle);
    expect($("#run-status .govuk-tag--orange").text().trim()).toBe("Completed with errors");
    expect($("#run-details").text()).toContain("Migration");
    expect($("#run-bytes").text()).toContain("3.0 KB");
    const rows = $("#run-tallies tbody tr");
    expect(rows.eq(0).find("th").text().trim()).toBe("Artefact");
    expect(
      rows
        .eq(0)
        .find("td")
        .map((_, cell) => $(cell).text().trim())
        .get()
    ).toEqual(["14", "5", "0", "9"]);
    expect(rows.eq(1).find("td").first().text().trim()).toBe(en.tallies.notCountedYet);
    expect($('a.govuk-back-link[href="/migration-publications"]')).toHaveLength(1);
  });

  it("should tag a dry run in grey and label its counts as would migrate", () => {
    const { $ } = renderPage({ run: buildRun({ isDryRun: true, modeText: "Dry run" }) });

    expect($("#run-status .govuk-tag--grey").text().trim()).toBe("Dry run");
    expect($("#run-tallies thead th").eq(2).text().trim()).toBe(en.tallies.wouldMigrate);
  });

  it("should offer a refresh link, never a meta refresh, while the run is in progress", () => {
    const { $ } = renderPage({ run: buildRun({ isInProgress: true, statusTag: { text: "In progress", classes: "govuk-tag--blue" } }) });

    expect($("#refresh-link").attr("href")).toBe("/migration-publications-run/run-1");
    expect($('meta[http-equiv="refresh"]')).toHaveLength(0);
  });

  it("should show why a failed run stopped", () => {
    const { $ } = renderPage({ run: buildRun({ reasonText: "Stopped: too many failures" }) });

    expect($("#run-reason").text().trim()).toBe("Stopped: too many failures");
  });

  it("should list why records were skipped by artefact and file", () => {
    const { $ } = renderPage({ run: buildRun({ skipReasons: [{ reason: "Already in AI CaTH", artefacts: 5, files: 19 }] }) });

    expect(
      $("#run-skip-reasons thead th")
        .map((_, cell) => $(cell).text().trim())
        .get()
    ).toEqual(["Reason", "Artefacts", "Files"]);
    expect(
      $("#run-skip-reasons tbody tr")
        .find("th, td")
        .map((_, cell) => $(cell).text().trim())
        .get()
    ).toEqual(["Already in AI CaTH", "5", "19"]);
  });

  it("should say no records failed, with no accordion or CSV, when there are none", () => {
    const { $ } = renderPage();

    expect($("#no-failures").text().trim()).toBe(en.noFailures);
    expect($("#run-failures")).toHaveLength(0);
    expect($("#download-csv")).toHaveLength(0);
  });

  it("should show a section per reason with artefact ID, record type and file name, and a CSV link per reason", () => {
    const { $ } = renderPage({ totalFailures: 1, failureSections: [buildSection()] });

    expect($("#download-csv").attr("href")).toBe("/migration-publications-run/run-1/failures");
    expect($("#run-failures #failures-file-missing").text().trim()).toBe("File is missing in OG CaTH");
    const table = $("#failures-file-missing-table");
    expect(
      table
        .find("thead th")
        .map((_, cell) => $(cell).text().trim())
        .get()
    ).toEqual(["OG CaTH artefact ID", "Record type", "File name"]);
    const cells = table.find("tbody tr td");
    expect(cells.eq(FAILURE_COLUMN.artefactId).text().trim()).toBe("a-2");
    expect(cells.eq(FAILURE_COLUMN.fileName).text().trim()).toBe("a-2.pdf");
    expect($("#failures-file-missing-csv").attr("href")).toBe("/migration-publications-run/run-1/failures?reason=FILE_MISSING");
  });

  it("should add the Detail column only in a section that has a detail", () => {
    const { $ } = renderPage({
      totalFailures: 2,
      failureSections: [
        buildSection(),
        buildSection({
          id: "failures-invalid-payload",
          hasDetail: true,
          rows: [{ artefactId: "a-1", recordType: "Artefact", fileName: "", reason: "x", detail: "not valid JSON" }]
        })
      ]
    });

    expect($("#failures-file-missing-table thead th")).toHaveLength(3);
    expect($("#failures-invalid-payload-table thead th").eq(FAILURE_COLUMN.detail).text().trim()).toBe("Detail");
    expect($("#failures-invalid-payload-table tbody td").eq(FAILURE_COLUMN.detail).text().trim()).toBe("not valid JSON");
  });

  it("should render Welsh content", () => {
    const { $ } = renderPage({ totalFailures: 1, failureSections: [buildSection()] }, cy);

    expect($("h1").text().trim()).toBe(cy.pageTitle);
    expect($("#failures-file-missing-table thead th").first().text().trim()).toBe(publicationMigrationCy.csvHeadings.artefactId);
    expect($('a.govuk-back-link[href="/migration-publications?lng=cy"]')).toHaveLength(1);
  });

  it("should leave out the not migrated section when the run has no notes", () => {
    const { $ } = renderPage();

    expect($("#not-migrated-heading")).toHaveLength(0);
    expect($("#run-not-migrated")).toHaveLength(0);
    expect($("#download-not-migrated-csv")).toHaveLength(0);
  });

  it("should show the publications not migrated by reason, with their detail and CSV links, apart from the failures", () => {
    const { $ } = renderPage({ notMigratedGroup: buildNoteGroup("NOT_MIGRATED", [buildNoteSection()], "1 publication not migrated") });

    expect($("#not-migrated-heading").text().trim()).toBe(en.notMigrated.heading);
    expect($("#not-migrated-heading").next("p").text().trim()).toBe(en.notMigrated.intro);
    expect($("#not-migrated-count").text().trim()).toBe("1 publication not migrated");
    expect($("#download-not-migrated-csv").attr("href")).toBe(`${RUN_HREF}/notes?kind=NOT_MIGRATED`);
    expect($("#download-not-migrated-csv").text().trim()).toBe(en.notMigrated.downloadAllCsv);
    expect($("#run-not-migrated #not-migrated-no-match-location").text().trim()).toBe("OG CaTH could not match the publication to a court");
    expect($("#run-failures")).toHaveLength(0);
    const table = $("#not-migrated-no-match-location-table");
    expect(
      table
        .find("thead th")
        .map((_, cell) => $(cell).text().trim())
        .get()
    ).toEqual(["OG CaTH artefact ID", "Detail"]);
    const cells = table.find("tbody tr td");
    expect(cells.eq(NOTE_COLUMN.artefactId).text().trim()).toBe("a-6");
    expect(cells.eq(NOTE_COLUMN.detail).text().trim()).toBe("location NoMatch999");
    const sectionCsv = $("#not-migrated-no-match-location-csv");
    expect(sectionCsv.attr("href")).toBe(`${RUN_HREF}/notes?kind=NOT_MIGRATED&reason=NO_MATCH_LOCATION`);
    expect(sectionCsv.text().trim()).toBe(`${en.notMigrated.downloadSectionCsv}: OG CaTH could not match the publication to a court`);
  });

  it("should open a paged note section and link its pages to that section", () => {
    const pageHref = (page: number) => `${RUN_HREF}?noteKind=NOT_MIGRATED&noteReason=NO_MATCH_LOCATION&notePage=${page}#not-migrated-no-match-location`;
    const { $ } = renderPage({
      notMigratedGroup: buildNoteGroup(
        "NOT_MIGRATED",
        [
          buildNoteSection({
            isExpanded: true,
            pagination: {
              landmarkLabel: "Pages of publications not migrated: OG CaTH could not match the publication to a court",
              next: { href: pageHref(2), labelText: "Next" },
              items: [
                { number: 1, href: pageHref(1), current: true },
                { number: 2, href: pageHref(2), current: false }
              ]
            }
          })
        ],
        "51 publications not migrated"
      )
    });

    const section = $("#run-not-migrated .govuk-accordion__section");
    expect(section.hasClass("govuk-accordion__section--expanded")).toBe(true);
    const pagination = section.find("nav.govuk-pagination");
    expect(pagination.attr("aria-label")).toBe("Pages of publications not migrated: OG CaTH could not match the publication to a court");
    expect(pagination.find(".govuk-pagination__next a").attr("href")).toBe(pageHref(2));
    expect(pagination.find(".govuk-pagination__item--current a").text().trim()).toBe("1");
  });

  it("should render the note sections in Welsh", () => {
    const { $ } = renderPage(
      {
        notMigratedGroup: buildNoteGroup("NOT_MIGRATED", [buildNoteSection()], cy.notMigrated.count(1))
      },
      cy
    );

    expect($("#not-migrated-heading").text().trim()).toBe(cy.notMigrated.heading);
    expect($("#download-not-migrated-csv").text().trim()).toBe(cy.notMigrated.downloadAllCsv);
    expect($("#not-migrated-no-match-location-table thead th").eq(NOTE_COLUMN.detail).text().trim()).toBe(publicationMigrationCy.csvHeadings.detail);
    expect($("#run-not-migrated").attr("data-i18n.show-all-sections")).toBe(cy.accordion.showAllSections);
  });

  it("should link to the Excel of publications once the run has finished", () => {
    const { $ } = renderPage({ totalPublications: 2, publicationsCountText: "2 publications would be migrated" });

    expect($("#publications-heading").text().trim()).toBe(en.publicationsHeading);
    expect($("#publications-count").text().trim()).toBe("2 publications would be migrated");
    expect($("#download-publications-excel").attr("href")).toBe(`${RUN_HREF}/publications`);
    expect($("#download-publications-excel").text().trim()).toBe(en.downloadPublicationsExcel);
    expect($("#no-publications")).toHaveLength(0);
  });

  it("should say there are no publications to list, with no Excel link, when the run recorded none", () => {
    const { $ } = renderPage();

    expect($("#no-publications").text().trim()).toBe(en.noPublications);
    expect($("#download-publications-excel")).toHaveLength(0);
  });

  it("should leave out the publications section while the run is in progress", () => {
    const { $ } = renderPage({ run: buildRun({ isInProgress: true }), totalPublications: 2 });

    expect($("#publications-heading")).toHaveLength(0);
    expect($("#download-publications-excel")).toHaveLength(0);
  });

  it("should offer Migrate publications at the bottom of a dry run that can be migrated", () => {
    const { $ } = renderPage({ run: buildRun({ isDryRun: true, isMigratable: true }) });

    expect($("#migrate-heading").text().trim()).toBe(en.migrateHeading);
    expect($("#migrate-form").attr("method")).toBe("post");
    expect($("#migrate-form").attr("action")).toBe(RUN_HREF);
    expect($("#migrate-button").text().trim()).toBe(en.migrateButton);
    expect($("#migrate-button").hasClass("govuk-button--warning")).toBe(true);
    const headings = $("main h2")
      .map((_, heading) => $(heading).text().trim())
      .get();
    expect(headings.at(-1)).toBe(en.migrateHeading);
  });

  it("should not offer Migrate publications for a run that cannot be migrated", () => {
    const { $ } = renderPage({ run: buildRun({ isMigratable: false }) });

    expect($("#migrate-form")).toHaveLength(0);
    expect($("#migrate-button")).toHaveLength(0);
  });

  it("should show an error summary, and prefix the title, when Migrate publications could not count OG CaTH", () => {
    const { $ } = renderPage({ run: buildRun({ isDryRun: true, isMigratable: true }), errors: [{ text: "OG CaTH took too long" }] });

    expect($(".govuk-error-summary").text()).toContain(en.errorSummaryTitle);
    expect($(".govuk-error-summary__list li").text().trim()).toBe("OG CaTH took too long");
    expect($("title").text()).toContain(en.errorTitlePrefix);
  });

  it("should render the publications section and Migrate publications in Welsh", () => {
    const { $ } = renderPage({ run: buildRun({ isDryRun: true, isMigratable: true }), totalPublications: 1, publicationsCountText: "x" }, cy);

    expect($("#publications-heading").text().trim()).toBe(cy.publicationsHeading);
    expect($("#download-publications-excel").text().trim()).toBe(cy.downloadPublicationsExcel);
    expect($("#migrate-button").text().trim()).toBe(cy.migrateButton);
  });

  it("should have the same content keys in English and Welsh", () => {
    const keyPaths = (value: object, prefix = ""): string[] =>
      Object.entries(value)
        .flatMap(([key, child]) => (typeof child === "object" && child !== null ? keyPaths(child, `${prefix}${key}.`) : [`${prefix}${key}`]))
        .sort();
    expect(keyPaths(cy)).toEqual(keyPaths(en));
  });
});
