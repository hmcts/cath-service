import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en as updateEn } from "../update-court-regions/en.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/add-court-regions/index.njk";
const ITEMS = [
  { value: "1", text: "Wales", checked: true },
  { value: "2", text: "London", checked: false }
];

let env: nunjucks.Environment;

function renderRegions(overrides: Record<string, unknown> = {}, t: typeof en = en) {
  return render(env, TEMPLATE, { t, mode: "add", items: ITEMS, fieldErrors: {}, backLink: "/add-court-details", ...overrides });
}

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("add-court-regions template", () => {
  it("should render the legend as the page heading with the hint", () => {
    const { $ } = renderRegions();

    expect($("legend h1").text().trim()).toBe(en.regions.heading);
    expect($("#regionIds-hint").text().trim()).toBe(en.regions.hint);
    expect($(".govuk-caption-l").text().trim()).toBe(en.caption);
  });

  it("should render a checkbox per region with the first one linkable from the error summary", () => {
    const { $ } = renderRegions();

    expect($("input[name='regionIds']")).toHaveLength(2);
    expect($("input#regionIds").attr("value")).toBe("1");
    expect($("input#regionIds").attr("checked")).toBeDefined();
    expect($("input[value='2']").attr("checked")).toBeUndefined();
  });

  it("should not render errors when there are none", () => {
    const { $ } = renderRegions();

    assertNoErrors($);
    expect($(".govuk-form-group--error")).toHaveLength(0);
  });

  it("should render the fieldset error", () => {
    const { $ } = renderRegions({
      errors: [{ text: "Select at least one region", href: "#regionIds" }],
      fieldErrors: { regionIds: { text: "Select at least one region" } }
    });

    assertErrorSummary($, ["Select at least one region"]);
    expect($(".govuk-form-group--error")).toHaveLength(1);
    expect($("#regionIds-error").text()).toContain("Select at least one region");
  });

  it("should render the update caption and Welsh content", () => {
    expect(renderRegions({ mode: "update" }, updateEn).$(".govuk-caption-l").text().trim()).toBe("Update a court or tribunal");
    expect(renderRegions({}, cy).$("legend h1").text().trim()).toBe(cy.regions.heading);
  });

  it("should have matching English and Welsh keys", () => {
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
  });
});
