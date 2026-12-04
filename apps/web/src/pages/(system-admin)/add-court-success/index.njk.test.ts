import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy as updateCy } from "../update-court-success/cy.js";
import { en as updateEn } from "../update-court-success/en.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/add-court-success/index.njk";

let env: nunjucks.Environment;

function renderSuccess(t: typeof en, hasReference: boolean, courtName = "Newport Court") {
  return render(env, TEMPLATE, { t, courtName, locationIdText: t.locationIdText(390), hasReference, referenceDataLink: "/reference-data" });
}

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("add-court-success template", () => {
  it("should render the panel with the court name and location ID", () => {
    const { $ } = renderSuccess(en, true);

    expect($(".govuk-panel__title").text().trim()).toBe("Court added");
    expect($(".govuk-panel__body").text()).toContain("Newport Court");
    expect($(".govuk-panel__body").text()).toContain("Location ID: 390");
  });

  it("should escape the court name", () => {
    const { $ } = renderSuccess(en, true, "<b>Court</b>");

    expect($(".govuk-panel__body b")).toHaveLength(0);
    expect($(".govuk-panel__body").text()).toContain("<b>Court</b>");
  });

  it("should show the inset text only when the court has no reference", () => {
    expect(renderSuccess(en, false).$(".govuk-inset-text").text().trim()).toBe(en.noReferenceText);
    expect(renderSuccess(en, true).$(".govuk-inset-text")).toHaveLength(0);
  });

  it("should link to another court and back to reference data", () => {
    const { $ } = renderSuccess(en, true);

    const links = $(".govuk-list a");
    expect(links.eq(0).attr("href")).toBe("/add-court-details?new=true");
    expect(links.eq(0).text().trim()).toBe("Add another court");
    expect(links.eq(1).attr("href")).toBe("/reference-data");
  });

  it("should render the update panel and its links", () => {
    const { $ } = renderSuccess(updateEn, true);

    expect($(".govuk-panel__title").text().trim()).toBe("Court updated");
    expect($(".govuk-list a").eq(0).attr("href")).toBe("/update-court-search");
  });

  it("should render Welsh content and have matching keys", () => {
    const { $ } = renderSuccess(cy, false);

    expect($(".govuk-panel__title").text().trim()).toBe(cy.panelTitle);
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(updateCy).sort()).toEqual(Object.keys(updateEn).sort());
  });
});
