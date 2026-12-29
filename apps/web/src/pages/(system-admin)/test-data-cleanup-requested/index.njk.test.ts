import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/test-data-cleanup-requested/index.njk";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function renderPage() {
  return render(env, TEMPLATE, {
    ...en,
    back: "Back",
    criteriaRows: [{ key: { text: "Prefix" }, value: { text: "E2E_123_" } }],
    countRows: [{ key: { text: "Total" }, value: { text: "3" } }]
  });
}

describe("test-data-cleanup-requested template", () => {
  it("should render a confirmation panel with the heading as the h1", () => {
    const { $ } = renderPage();

    expect($(".govuk-panel h1.govuk-panel__title").text()).toContain(en.pageTitle);
    expect($(".govuk-panel__body").text()).toContain(en.panelBody);
    expect($("h1")).toHaveLength(1);
  });

  it("should summarise the criteria and counts and link to the requests list", () => {
    const { $ } = renderPage();

    expect($("#criteria").text()).toContain("E2E_123_");
    expect($("#counts").text()).toContain("3");
    expect($('a[href="/test-data-cleanup-requests"]').text()).toContain(en.viewRequestsLink);
    expect($('a[href="/test-data-cleanup"]').text()).toContain(en.newSearchLink);
  });

  it("should link to the requests list", () => {
    const { $ } = renderPage();

    expect($('a[href="/test-data-cleanup-requests"]')).toHaveLength(1);
  });
});
