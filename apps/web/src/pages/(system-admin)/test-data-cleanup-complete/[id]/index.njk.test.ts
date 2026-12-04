import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/test-data-cleanup-complete/[id]/index.njk";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../../"), path.join(__dirname, "../../../../../../../libs/web-core/src/views")]);
});

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    back: "Back",
    lngParam: "",
    requestId: "r-1",
    hasErrors: false,
    panelText: "4 records deleted",
    deletedRows: [
      { key: { text: "Users" }, value: { text: "4" } },
      { key: { text: "Total" }, value: { text: "4" } }
    ],
    fileRows: [
      { key: { text: en.files.artefact }, value: { text: "1" } },
      { key: { text: en.files.publications }, value: { text: "2" } }
    ],
    problems: [],
    ...overrides
  });
}

describe("test-data-cleanup-complete template", () => {
  it("should render a confirmation panel with the deleted counts and files", () => {
    const { $ } = renderPage();

    expect($(".govuk-panel h1").text()).toContain(en.pageTitle);
    expect($("title").text()).toContain(en.pageTitle);
    expect($(".govuk-panel__body").text()).toContain("4 records deleted");
    expect($("#deleted .govuk-summary-list__row")).toHaveLength(2);
    expect($("#files").text()).toContain(en.files.publications);
    expect($("#problems")).toHaveLength(0);
  });

  it("should replace the panel with a warning and list the problems when there were errors", () => {
    const { $ } = renderPage({ hasErrors: true, pageTitle: en.pageTitleWithErrors, problems: ["Regions: DB error"] });

    expect($(".govuk-panel")).toHaveLength(0);
    expect($("h1").text()).toContain(en.pageTitleWithErrors);
    expect($("title").text()).toContain(en.pageTitleWithErrors);
    expect($(".govuk-warning-text").text()).toContain(en.withErrorsWarning);
    expect($("#problems li").text()).toBe("Regions: DB error");
  });

  it("should render Welsh content and keep the language on links", () => {
    const { $ } = renderPage({ lngParam: "?lng=cy" }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($('a[href="/test-data-cleanup-request/r-1?lng=cy"]')).toHaveLength(1);
    expect($('a[href="/test-data-cleanup-requests?lng=cy"]')).toHaveLength(1);
  });
});
