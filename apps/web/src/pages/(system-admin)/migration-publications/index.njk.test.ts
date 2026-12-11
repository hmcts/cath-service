import path from "node:path";
import { fileURLToPath } from "node:url";
import { publicationMigrationCy, publicationMigrationEn } from "@hmcts/migration";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-publications/index.njk";
const COLUMN = { started: 0, type: 1, options: 2, status: 3, artefacts: 4, files: 5, details: 6 };

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function buildHistoryRow(overrides = {}) {
  return {
    runId: "run-1",
    startedAt: "30 November 2026 at 10:00",
    startedByEmail: "admin@example.com",
    modeText: "Migration",
    isDryRun: false,
    statusTag: { text: "Completed", classes: "govuk-tag--green" },
    optionsText: "All publications; source systems: all source systems",
    artefactCounts: ["5 migrated", "0 skipped", "9 failed"],
    fileCounts: ["8 migrated", "10 skipped", "1 failed"],
    href: "/migration-publications-run/run-1",
    linkLabel: "run started at 30 November 2026 at 10:00",
    ...overrides
  };
}

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  const p = locale === cy ? publicationMigrationCy : publicationMigrationEn;
  return render(env, TEMPLATE, {
    ...locale,
    lngParam: locale === cy ? "?lng=cy" : "",
    isConfigured: true,
    notConfiguredText: p.notConfigured,
    countRows: [
      [{ text: locale.counts.artefacts }, { text: "15", format: "numeric" }, { text: "5", format: "numeric" }],
      [{ text: locale.counts.flatFiles }, { text: "2", format: "numeric" }, { text: "2", format: "numeric" }],
      [{ text: locale.counts.publicationFiles }, { text: "19 (2.0 KB)", format: "numeric" }, { text: locale.notTracked, format: "numeric" }]
    ],
    countsHint: locale.ogNotCounted,
    breakdownRows: [[{ text: "SNL" }, { text: "4", format: "numeric" }, { text: "0", format: "numeric" }]],
    summaryRows: [
      { key: { text: locale.summary.newData }, value: { text: locale.summary.newDataNotChecked } },
      { key: { text: locale.summary.lastRun }, value: { text: locale.summary.noRunsYet } }
    ],
    scopeLabels: p.scopes,
    sourceSystemItems: Object.entries(p.sourceSystems).map(([value, text]) => ({ value, text })),
    history: [],
    fieldErrors: {},
    data: { sourceSystems: [] },
    ...overrides
  });
}

describe("migration-publications template", () => {
  it("should render the heading, the OG and AI CaTH counts and the breakdown by source system", () => {
    const { $ } = renderPage();

    expect($("h1").text().trim()).toBe(en.pageTitle);
    expect(
      $("#migration-counts thead th")
        .map((_, cell) => $(cell).text().trim())
        .get()
    ).toEqual(["Record", "OG CaTH", "AI CaTH"]);
    expect($("#migration-counts tbody tr")).toHaveLength(3);
    expect($("#migration-counts tbody tr").eq(2).find("th").text().trim()).toBe("Publication files");
    expect($("#migration-counts tbody tr").eq(2).find("td").first().text().trim()).toBe("19 (2.0 KB)");
    expect($("#migration-counts-hint").text()).toContain(en.ogNotCounted);
    expect($("#source-system-breakdown tbody tr th").text().trim()).toBe("SNL");
    expect($("#no-breakdown")).toHaveLength(0);
    expect(
      $("#migration-summary .govuk-summary-list__key")
        .map((_, key) => $(key).text().trim())
        .get()
    ).toEqual(["New data available", "Last run"]);
    assertNoErrors($);
  });

  it("should say so when neither system has any publications", () => {
    const { $ } = renderPage({ breakdownRows: [] });

    expect($("#source-system-breakdown")).toHaveLength(0);
    expect($("#no-breakdown").text().trim()).toBe(en.noBreakdown);
  });

  it("should render the scope radios with the date and artefact ID reveals, the source systems and the expired checkbox", () => {
    const { $ } = renderPage();

    expect($("#migration-options").attr("action")).toBe("/migration-publications");
    expect($("#migration-options").attr("novalidate")).toBeDefined();
    expect(
      $('input[name="scope"]')
        .map((_, input) => $(input).val())
        .get()
    ).toEqual(["ALL", "DATE_RANGE", "INDIVIDUAL"]);
    expect($("#conditional-scope-2 #dateFrom-day")).toHaveLength(1);
    expect($("#conditional-scope-2 #dateTo-year")).toHaveLength(1);
    expect($("#conditional-scope-3 #artefactId")).toHaveLength(1);
    expect(
      $('input[name="sourceSystems"]')
        .map((_, input) => $(input).val())
        .get()
    ).toEqual(["SNL", "COMMON_PLATFORM", "CP_CATH", "PDDA", "MANUAL_UPLOAD", "OTHER"]);
    expect($('label[for="sourceSystems-6"]').text().trim()).toBe("Other source systems");
    expect($('input[name="includeExpired"]').val()).toBe("true");
    expect($('input[name="includeExpired"]').attr("checked")).toBeUndefined();
  });

  it("should put Dry run first, then Start migration as a warning, then Check for new data", () => {
    const { $ } = renderPage();

    const buttons = $("#migration-options button");
    expect(buttons.map((_, button) => $(button).attr("value")).get()).toEqual(["dryRun", "start", "checkNewData"]);
    expect($("#start-button").hasClass("govuk-button--warning")).toBe(true);
    expect($("#check-new-data-button").hasClass("govuk-button--secondary")).toBe(true);
  });

  it("should keep the answers given", () => {
    const { $ } = renderPage({
      data: {
        scope: "DATE_RANGE",
        "dateFrom-day": "2",
        "dateFrom-month": "3",
        "dateFrom-year": "2026",
        sourceSystems: ["PDDA", "OTHER"],
        includeExpired: "true",
        artefactId: "x"
      }
    });

    expect($('input[name="scope"][value="DATE_RANGE"]').attr("checked")).toBeDefined();
    expect($("#dateFrom-day").val()).toBe("2");
    expect(
      $('input[name="sourceSystems"]:checked')
        .map((_, input) => $(input).val())
        .get()
    ).toEqual(["PDDA", "OTHER"]);
    expect($('input[name="includeExpired"]').attr("checked")).toBeDefined();
    expect($("#artefactId").val()).toBe("x");
  });

  it("should link the error summary to the fields and mark them in error", () => {
    const { $ } = renderPage({
      errors: [
        { text: en.validation.dateFrom.required, href: "#dateFrom-day" },
        { text: en.validation.artefactIdRequired, href: "#artefactId" }
      ],
      fieldErrors: {
        dateFrom: { text: en.validation.dateFrom.required, highlight: ["day", "month", "year"] },
        dateTo: { text: en.validation.dateTo.missingParts(["year"]), highlight: ["year"] },
        artefactId: { text: en.validation.artefactIdRequired, highlight: [] },
        scope: { text: en.validation.scopeRequired, highlight: [] }
      }
    });

    assertErrorSummary($, [en.validation.dateFrom.required, en.validation.artefactIdRequired]);
    expect($(".govuk-error-summary a").first().attr("href")).toBe("#dateFrom-day");
    expect($("#dateFrom-day").hasClass("govuk-input--error")).toBe(true);
    expect($("#dateTo-day").hasClass("govuk-input--error")).toBe(false);
    expect($("#dateTo-year").hasClass("govuk-input--error")).toBe(true);
    expect($("#artefactId-error").text()).toContain(en.validation.artefactIdRequired);
    expect($("#scope-error").text()).toContain(en.validation.scopeRequired);
  });

  it("should start the page title with Error: only when there are errors", () => {
    const withErrors = renderPage({ errors: [{ text: "OG CaTH could not be reached. Try again later." }] }).$;
    const title = (html: string) => html.replace(/\s+/g, " ").trim();
    expect(title(withErrors("title").text())).toMatch(/^Error: Publications/);
    expect(title(renderPage().$("title").text())).toMatch(/^Publications/);
  });

  it("should show a non-field error in the summary without a link", () => {
    const { $ } = renderPage({ errors: [{ text: "OG CaTH could not be reached. Try again later." }] });
    assertErrorSummary($, ["OG CaTH could not be reached. Try again later."]);
    expect($(".govuk-error-summary a")).toHaveLength(0);
  });

  it("should say what Check for new data counts and what it does not", () => {
    expect(renderPage().$("#new-data-hint").text().trim()).toBe(en.summary.newDataHint);
  });

  it("should replace the form with the not configured text", () => {
    const { $ } = renderPage({ isConfigured: false });

    expect($("#not-configured").text()).toContain(publicationMigrationEn.notConfigured);
    expect($("#migration-options")).toHaveLength(0);
  });

  it("should replace the form with the migration in progress, linking to it when it can", () => {
    const withLink = renderPage({ activeRun: { text: "A migration of users is already in progress.", href: "/migration-users-run/run-2" } }).$;
    const withoutLink = renderPage({ activeRun: { text: "A migration is already in progress." } }).$;

    expect(withLink("#migration-options")).toHaveLength(0);
    expect(withLink('#active-run a[href="/migration-users-run/run-2"]').text()).toBe(en.viewActiveRun);
    expect(withoutLink("#active-run a")).toHaveLength(0);
  });

  it("should show a banner linking to a latest run that needs attention", () => {
    const { $ } = renderPage({
      latestRunBanner: { title: en.latestRunProblem, text: "The run finished as failed.", href: "/migration-publications-run/run-1" }
    });

    expect($(".govuk-notification-banner__title").text()).toContain(en.latestRunProblem);
    expect($('.govuk-notification-banner a[href="/migration-publications-run/run-1"]').text()).toBe(en.viewRun);
  });

  it("should say when there are no runs", () => {
    const { $ } = renderPage();

    expect($("#no-runs").text().trim()).toBe(en.noRuns);
    expect($("#run-history")).toHaveLength(0);
  });

  it.each([
    ["Completed", "govuk-tag--green"],
    ["In progress", "govuk-tag--blue"],
    ["Failed", "govuk-tag--red"],
    ["Completed with errors", "govuk-tag--orange"]
  ])("should show the %s status as a text tag", (text, classes) => {
    const { $ } = renderPage({ history: [buildHistoryRow({ statusTag: { text, classes } })] });

    const tag = $("#run-history tbody tr td").eq(COLUMN.status).find(".govuk-tag");
    expect(tag.text().trim()).toBe(text);
    expect(tag.hasClass(classes)).toBe(true);
  });

  it("should list each run with who started it, its filters, a grey Dry run tag, the counts and a link", () => {
    const { $ } = renderPage({
      history: [
        buildHistoryRow({ isDryRun: true, modeText: "Dry run", reasonText: "Stopped: too many failures" }),
        buildHistoryRow({ runId: "run-2", href: "/migration-publications-run/run-2" })
      ]
    });

    const rows = $("#run-history tbody tr");
    const cells = rows.first().find("td");
    expect(rows).toHaveLength(2);
    expect(
      $("#run-history thead th")
        .map((_, cell) => $(cell).text().trim())
        .get()
    ).toEqual(["Started", "Type", "Publications selected", "Status", "Artefacts", "Files", "Details"]);
    expect(cells.eq(COLUMN.started).text()).toContain("admin@example.com");
    expect(cells.eq(COLUMN.type).find(".govuk-tag--grey").text().trim()).toBe("Dry run");
    expect(rows.eq(1).find("td").eq(COLUMN.type).find(".govuk-tag")).toHaveLength(0);
    expect(cells.eq(COLUMN.options).text().trim()).toBe("All publications; source systems: all source systems");
    expect(cells.eq(COLUMN.status).text()).toContain("Stopped: too many failures");
    expect(
      cells
        .eq(COLUMN.artefacts)
        .find("li")
        .map((_, item) => $(item).text())
        .get()
    ).toEqual(["5 migrated", "0 skipped", "9 failed"]);
    expect(cells.eq(COLUMN.files).find("li")).toHaveLength(3);
    expect(cells.eq(COLUMN.details).find("a").attr("href")).toBe("/migration-publications-run/run-1");
    expect(cells.eq(COLUMN.details).find(".govuk-visually-hidden").text().trim()).toBe("run started at 30 November 2026 at 10:00");
  });

  it("should render Welsh content and keep the language on links", () => {
    const { $ } = renderPage({}, cy);

    expect($("h1").text().trim()).toBe(cy.pageTitle);
    expect($("h2").first().text().trim()).toBe("Crynodeb");
    expect($('a.govuk-back-link[href="/migration?lng=cy"]').text()).toBe(cy.back);
    expect($("#migration-options").attr("action")).toBe("/migration-publications?lng=cy");
    expect($("#check-new-data-button").text().trim()).toBe(cy.checkNewDataButton);
    expect($('label[for="scope"]').text().trim()).toBe(publicationMigrationCy.scopes.ALL);
  });

  it("should offer an optional court search that posts the court's location ID", () => {
    const { $ } = renderPage();

    const input = $("input#court");
    expect($('label[for="court"]').text().trim()).toBe(en.courtLabel);
    expect($("#court-hint").text().trim()).toBe(en.courtHint);
    expect(input.attr("name")).toBe("locationId");
    expect(input.attr("data-autocomplete")).toBe("true");
    expect(input.attr("data-locale")).toBe("en");
    expect(input.attr("data-no-results-message")).toBe(en.courtNoResults);
    expect(input.closest("form").attr("id")).toBe("migration-options");
  });

  it("should fill the court search again with the chosen court, and show its error", () => {
    const { $ } = renderPage({
      data: { sourceSystems: [], courtLocationId: "240", courtText: "Oxford Combined Court Centre" },
      fieldErrors: { court: { text: en.validation.courtNotSelected, highlight: [] } }
    });

    expect($("input#court").val()).toBe("Oxford Combined Court Centre");
    expect($("input#court").attr("data-location-id")).toBe("240");
    expect($("#court-error").text()).toContain(en.validation.courtNotSelected);
    expect($("input#court").hasClass("govuk-input--error")).toBe(true);
  });

  it("should render the court search in Welsh", () => {
    const { $ } = renderPage({}, cy);

    expect($('label[for="court"]').text().trim()).toBe(cy.courtLabel);
    expect($("input#court").attr("data-locale")).toBe("cy");
  });

  it("should offer the temporary OG CaTH test upload only when it is enabled", () => {
    const { $: enabled } = renderPage({ isOgTestUploadEnabled: true });
    const { $: disabled } = renderPage({ isOgTestUploadEnabled: false });

    expect(enabled("#og-test-upload-heading").text().trim()).toBe(en.ogTestUpload.heading);
    expect(enabled("#og-test-upload-form").attr("action")).toBe("/migration-publications-og-test-upload");
    expect(enabled("#og-test-upload-form").attr("method")).toBe("post");
    expect(enabled("#og-test-upload-button").text().trim()).toBe(en.ogTestUpload.button);
    expect(enabled(".govuk-warning-text").text()).toContain(en.ogTestUpload.warning);
    expect(disabled("#og-test-upload-form")).toHaveLength(0);
  });

  it("should keep the Welsh language on the OG CaTH test upload", () => {
    const { $ } = renderPage({ isOgTestUploadEnabled: true }, cy);

    expect($("#og-test-upload-form").attr("action")).toBe("/migration-publications-og-test-upload?lng=cy");
    expect($("#og-test-upload-button").text().trim()).toBe(cy.ogTestUpload.button);
  });

  it("should have the same content keys in English and Welsh", () => {
    const keyPaths = (value: object, prefix = ""): string[] =>
      Object.entries(value)
        .flatMap(([key, child]) => (typeof child === "object" && child !== null ? keyPaths(child, `${prefix}${key}.`) : [`${prefix}${key}`]))
        .sort();
    expect(keyPaths(cy)).toEqual(keyPaths(en));
  });
});
