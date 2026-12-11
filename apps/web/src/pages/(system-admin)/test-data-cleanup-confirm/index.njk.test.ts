import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/test-data-cleanup-confirm/index.njk";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    back: "Back",
    errorSummaryTitle: "There is a problem",
    lngParam: "",
    criteriaRows: [{ key: { text: "Prefix" }, value: { text: "E2E_123_" } }],
    countRows: [{ key: { text: "Total" }, value: { text: "2" } }],
    data: { confirmPrefix: "" },
    ...overrides
  });
}

describe("test-data-cleanup-confirm template", () => {
  it("should render the warning, the criteria, the counts and a labelled retype input", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.pageTitle);
    expect($(".govuk-warning-text").text()).toContain(en.warningText);
    expect($("#criteria").text()).toContain("E2E_123_");
    expect($("#counts").text()).toContain("2");
    expect($('label[for="confirmPrefix"]').text()).toContain(en.confirmLabel);
    expect($("#confirmPrefix-hint").text()).toContain(en.confirmHint);
    expect($("form[method=post][novalidate] button.govuk-button--warning").text()).toContain(en.sendButton);
    expect($('a.govuk-link[href="/test-data-cleanup-preview"]').text()).toContain(en.cancelLink);
  });

  it("should show the error summary linked to the input and keep the typed value", () => {
    const { $ } = renderPage({
      errors: [{ text: en.errorMessages.mismatch, href: "#confirmPrefix" }],
      confirmPrefixError: { text: en.errorMessages.mismatch },
      data: { confirmPrefix: "E2E_999_" }
    });

    expect($(".govuk-error-summary a[href='#confirmPrefix']").text()).toContain(en.errorMessages.mismatch);
    expect($("#confirmPrefix-error").text()).toContain(en.errorMessages.mismatch);
    expect($("#confirmPrefix").val()).toBe("E2E_999_");
  });

  it("should not show an error summary without errors", () => {
    expect(renderPage().$(".govuk-error-summary")).toHaveLength(0);
  });

  it("should render Welsh content and keep the language on links", () => {
    const { $ } = renderPage({ lngParam: "?lng=cy" }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($('a.govuk-back-link[href="/test-data-cleanup-preview?lng=cy"]')).toHaveLength(1);
  });
});
