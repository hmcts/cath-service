import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/add-court-sub-jurisdictions/index.njk";
const GROUPS = [
  {
    jurisdictionId: 1,
    legend: "Civil",
    idPrefix: "subJurisdictionIds-1",
    items: [
      { value: "1", text: "Civil Court", checked: false },
      { value: "2", text: "County Court", checked: true }
    ]
  },
  { jurisdictionId: 2, legend: "Crime", idPrefix: "subJurisdictionIds-2", items: [{ value: "3", text: "Crown Court", checked: false }] }
];

let env: nunjucks.Environment;

function renderPage(overrides: Record<string, unknown> = {}, t: typeof en = en) {
  return render(env, TEMPLATE, { t, mode: "add", groups: GROUPS, fieldErrors: {}, backLink: "/add-court-regions", ...overrides });
}

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("add-court-sub-jurisdictions template", () => {
  it("should render the page heading inside the outer fieldset", () => {
    const { $ } = renderPage();

    expect($("fieldset > legend h1").text().trim()).toBe(en.subJurisdictions.heading);
    expect($("#subJurisdictionIds-hint").text().trim()).toBe(en.subJurisdictions.hint);
  });

  it("should render a heading per jurisdiction inside a single fieldset", () => {
    const { $ } = renderPage();

    const headings = $("fieldset h2")
      .map((_, el) => $(el).text().trim())
      .get();
    expect(headings).toEqual(["Civil", "Crime"]);
    expect($("fieldset")).toHaveLength(1);
    expect($("fieldset fieldset")).toHaveLength(0);
    expect($("input[name='subJurisdictionIds']")).toHaveLength(3);
    expect($("input[value='2']").attr("checked")).toBeDefined();
  });

  it("should give every checkbox on the page a unique id", () => {
    const { $ } = renderPage();

    const ids = $("input[type='checkbox']")
      .map((_, el) => $(el).attr("id"))
      .get();
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe("subJurisdictionIds-1");
    expect(ids).toContain("subJurisdictionIds-2");
  });

  it("should not render errors when there are none", () => {
    const { $ } = renderPage();

    assertNoErrors($);
    expect($(".govuk-form-group--error")).toHaveLength(0);
  });

  it("should render the error on the outer fieldset", () => {
    const { $ } = renderPage({
      errors: [{ text: "Select at least one sub-jurisdiction", href: "#subJurisdictionIds-1" }],
      fieldErrors: { subJurisdictionIds: { text: "Select at least one sub-jurisdiction" } }
    });

    assertErrorSummary($, ["Select at least one sub-jurisdiction"]);
    expect($(".govuk-form-group--error")).toHaveLength(1);
    expect($("#subJurisdictionIds-error").text()).toContain("Select at least one sub-jurisdiction");
    expect($(".govuk-form-group--error > fieldset").attr("aria-describedby")).toBe("subJurisdictionIds-hint subJurisdictionIds-error");
  });

  it("should render Welsh content and have matching keys", () => {
    const { $ } = renderPage({}, cy);

    expect($("fieldset > legend h1").text().trim()).toBe(cy.subJurisdictions.heading);
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
  });
});
