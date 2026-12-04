import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/test-data-cleanup-preview/index.njk";
const COLUMN = { dataType: 0, identifier: 1, description: 2, date: 3 };

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    back: "Back",
    lngParam: "",
    total: 3,
    criteriaRows: [{ key: { text: "Prefix" }, value: { text: "E2E_123_" } }],
    countRows: [
      { key: { text: "Users" }, value: { text: "3" } },
      { key: { text: "Total" }, value: { text: "3" } }
    ],
    excludedByDateFilter: "",
    sampleRows: [[{ text: "Users" }, { text: "u-1" }, { text: "E2E_123_a@example.com" }, { text: "02/01/2026, 10:00" }]],
    ...overrides
  });
}

describe("test-data-cleanup-preview template", () => {
  it("should render the criteria, the counts and the sample table", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.pageTitle);
    expect($("#criteria .govuk-summary-list__value").first().text()).toContain("E2E_123_");
    expect($("#counts .govuk-summary-list__row")).toHaveLength(2);
    expect($("#samples caption").text()).toContain(en.samplesCaption);
    expect($("#samples thead th")).toHaveLength(4);
    const cells = $("#samples tbody tr").first().children();
    expect(cells.eq(COLUMN.dataType).is("th")).toBe(true);
    expect(cells.eq(COLUMN.identifier).text()).toContain("u-1");
    expect(cells.eq(COLUMN.description).text()).toContain("E2E_123_a@example.com");
    expect(cells.eq(COLUMN.date).text()).toContain("02/01/2026");
  });

  it("should link the Delete test data button to the confirm page", () => {
    const { $ } = renderPage();

    const button = $('a.govuk-button--warning[href="/test-data-cleanup-confirm"]');
    expect(button.text()).toContain(en.deleteButton);
    expect($("#no-matches")).toHaveLength(0);
  });

  it("should show the empty state with no Delete button when nothing matches", () => {
    const { $ } = renderPage({ total: 0 });

    expect($("#no-matches").text()).toContain(en.noMatchesHeading);
    expect($(".govuk-button")).toHaveLength(0);
    expect($("#samples")).toHaveLength(0);
    expect($('a.govuk-link[href="/test-data-cleanup"]').text()).toContain(en.changeCriteriaLink);
  });

  it("should list the data types the date range leaves out only when there are some", () => {
    expect(renderPage().$("#excluded-data-types")).toHaveLength(0);

    const { $ } = renderPage({ excludedByDateFilter: "Locations, Regions" });
    expect($(".govuk-inset-text").text()).toContain(en.excludedByDate);
    expect($("#excluded-data-types").text()).toBe("Locations, Regions");
  });

  it("should render Welsh content and keep the language on links", () => {
    const { $ } = renderPage({ lngParam: "?lng=cy" }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($('a.govuk-button[href="/test-data-cleanup-confirm?lng=cy"]').text()).toContain(cy.deleteButton);
    expect($('a.govuk-back-link[href="/test-data-cleanup?lng=cy"]')).toHaveLength(1);
  });
});
