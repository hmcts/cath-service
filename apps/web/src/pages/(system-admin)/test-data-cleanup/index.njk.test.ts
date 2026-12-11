import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en as sharedEn } from "../../../../../../libs/system-admin-pages/src/test-data-cleanup/locales/en.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/test-data-cleanup/index.njk";
const EMPTY_DATE = { day: "", month: "", year: "" };

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    back: sharedEn.back,
    errorSummaryTitle: sharedEn.errorSummaryTitle,
    lngParam: "",
    data: { prefix: "", dataTypes: [], createdFrom: EMPTY_DATE, createdTo: EMPTY_DATE, sourceSystems: [] },
    fieldErrors: {},
    dataTypeItems: [
      { value: "artefacts", text: "Publications", checked: false },
      { value: "users", text: "Users", checked: true }
    ],
    sourceSystemItems: [{ value: "SNL", text: "SNL", checked: false }],
    ...overrides
  });
}

describe("test-data-cleanup search template", () => {
  it("should render the heading, a labelled prefix input and the filters", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.pageTitle);
    expect($('label[for="prefix"]').text()).toContain(en.prefixLabel);
    expect($("input#prefix[name=prefix]")).toHaveLength(1);
    expect($('input[name="dataTypes"]')).toHaveLength(2);
    expect($('input[name="dataTypes"][value="users"]').attr("checked")).toBeDefined();
    expect($('input[name="sourceSystems"][value="SNL"]')).toHaveLength(1);
    expect($("form[method=post][novalidate]")).toHaveLength(1);
    expect($("button.govuk-button").text()).toContain(en.findButton);
  });

  it("should render a labelled day, month and year for both created dates", () => {
    const { $ } = renderPage({
      data: { prefix: "", dataTypes: [], createdFrom: { day: "5", month: "1", year: "2026" }, createdTo: EMPTY_DATE, sourceSystems: [] }
    });

    for (const name of ["createdFrom", "createdTo"]) {
      for (const part of ["day", "month", "year"]) {
        expect($(`input#${name}-${part}[name="${name}-${part}"]`)).toHaveLength(1);
      }
    }
    expect($("#createdFrom-day").val()).toBe("5");
    expect($("fieldset legend").text()).toContain(en.createdFromLegend);
    expect($('label[for="createdFrom-day"]').text()).toContain(en.dateParts.day);
  });

  it("should explain there are no source systems when there are no publications", () => {
    const { $ } = renderPage({ sourceSystemItems: [] });

    expect($('input[name="sourceSystems"]')).toHaveLength(0);
    expect($("#sourceSystems").text()).toContain(en.noSourceSystems);
  });

  it("should show the error summary and inline errors", () => {
    const { $ } = renderPage({
      errors: [
        { text: en.errorMessages["prefix-required"], href: "#prefix" },
        { text: en.errorMessages["created-to-invalid"], href: "#createdTo-day" }
      ],
      fieldErrors: { prefix: { text: en.errorMessages["prefix-required"] }, createdTo: { text: en.errorMessages["created-to-invalid"] } }
    });

    expect($(".govuk-error-summary a[href='#prefix']").text()).toContain(en.errorMessages["prefix-required"]);
    expect($("#prefix-error").text()).toContain(en.errorMessages["prefix-required"]);
    expect($("#createdTo-error").text()).toContain(en.errorMessages["created-to-invalid"]);
    expect($("#createdTo-day").hasClass("govuk-input--error")).toBe(true);
    expect($("#createdFrom-day").hasClass("govuk-input--error")).toBe(false);
  });

  it("should not show an error summary without errors", () => {
    const { $ } = renderPage();

    expect($(".govuk-error-summary")).toHaveLength(0);
  });

  it("should link back to migration and to the requests list, keeping the language", () => {
    const { $ } = renderPage({ lngParam: "?lng=cy" }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($('a.govuk-back-link[href="/migration?lng=cy"]')).toHaveLength(1);
    expect($('a[href="/test-data-cleanup-requests?lng=cy"]').text()).toContain(cy.viewRequestsLink);
    expect($('label[for="createdFrom-day"]').text()).toContain(cy.dateParts.day);
  });
});
