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
    refreshHref: "/migration-publications-run/run-1",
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

  it("should have the same content keys in English and Welsh", () => {
    const keyPaths = (value: object, prefix = ""): string[] =>
      Object.entries(value)
        .flatMap(([key, child]) => (typeof child === "object" && child !== null ? keyPaths(child, `${prefix}${key}.`) : [`${prefix}${key}`]))
        .sort();
    expect(keyPaths(cy)).toEqual(keyPaths(en));
  });
});
