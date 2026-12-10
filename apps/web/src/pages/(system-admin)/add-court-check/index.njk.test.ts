import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCheckAnswerRows } from "@hmcts/system-admin-pages";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy as updateCy } from "../update-court-check/cy.js";
import { en as updateEn } from "../update-court-check/en.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/add-court-check/index.njk";
const STATE = {
  locationId: 390,
  name: "Newport Court",
  welshName: "Llys Casnewydd",
  email: "",
  contactNo: "0123",
  regionIds: [1],
  subJurisdictionIds: [3],
  newReferences: [],
  removeReferenceIds: ["ref-1"],
  completedSteps: ["details", "regions", "subJurisdictions", "provenance"] as ("details" | "regions" | "subJurisdictions" | "provenance")[]
};
const LOOKUPS = {
  regions: [{ regionId: 1, name: "Wales", welshName: "Cymru" }],
  jurisdictions: [
    { jurisdictionId: 2, name: "Crime", welshName: "Trosedd", subJurisdictions: [{ subJurisdictionId: 3, name: "Crown Court", welshName: "Llys y Goron" }] }
  ],
  existingReferences: [{ locationReferenceId: "ref-1", provenance: "SNL", provenanceLocationId: "1", provenanceLocationType: "VENUE" }],
  locale: "en"
};

let env: nunjucks.Environment;

function renderCheck(mode: "add" | "update", t: typeof en, overrides: Record<string, unknown> = {}) {
  return render(env, TEMPLATE, { t, mode, rows: buildCheckAnswerRows(STATE, mode, LOOKUPS, t), backLink: `/${mode}-court-provenance`, ...overrides });
}

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("add-court-check template", () => {
  it("should render a row for every answer with its Change link", () => {
    const { $ } = renderCheck("add", en);

    expect($("h1").text().trim()).toBe("Check location details");
    expect(en.pageTitle).toBe("Check location details");
    expect($(".govuk-summary-list__row")).toHaveLength(8);
    const hrefs = $(".govuk-summary-list__actions a")
      .map((_, el) => $(el).attr("href"))
      .get();
    expect(hrefs).toHaveLength(8);
    expect(hrefs[0]).toBe("/add-court-details?change=true");
    expect(hrefs[5]).toBe("/add-court-regions?change=true");
    expect(hrefs[7]).toBe("/add-court-provenance?change=true");
    expect($(".govuk-summary-list__actions a").eq(1).find(".govuk-visually-hidden").text().trim()).toBe(en.check.name);
  });

  it("should show None for the missing reference and the add button", () => {
    const { $ } = renderCheck("add", en);

    expect($(".govuk-summary-list__value").eq(7).text().trim()).toBe("None");
    expect($("form button").text().trim()).toBe("Add court");
  });

  it("should add the removal row, drop the ID Change link and say Save changes in update mode", () => {
    const { $ } = renderCheck("update", updateEn);

    expect($(".govuk-summary-list__row")).toHaveLength(9);
    expect($(".govuk-summary-list__row").first().find(".govuk-summary-list__actions a")).toHaveLength(0);
    expect($(".govuk-summary-list__key").last().text().trim()).toBe(updateEn.check.referencesToRemove);
    expect($(".govuk-summary-list__value").last().text().trim()).toBe("SNL, 1, Venue");
    expect($("form button").text().trim()).toBe("Save changes");
  });

  it("should not have the removal row when nothing is being removed", () => {
    const { $ } = renderCheck("update", updateEn, { rows: buildCheckAnswerRows({ ...STATE, removeReferenceIds: [] }, "update", LOOKUPS, updateEn) });

    expect($(".govuk-summary-list__row")).toHaveLength(8);
    const keys = $(".govuk-summary-list__key")
      .map((_, el) => $(el).text().trim())
      .get();
    expect(keys).not.toContain(updateEn.check.referencesToRemove);
  });

  it("should not have the removal row in add mode", () => {
    const { $ } = renderCheck("add", en);

    const keys = $(".govuk-summary-list__key")
      .map((_, el) => $(el).text().trim())
      .get();
    expect(keys).not.toContain(en.check.referencesToRemove);
  });

  it("should render the save failure error summary only when present", () => {
    assertNoErrors(renderCheck("add", en).$);
    assertErrorSummary(renderCheck("add", en, { errors: [{ text: en.errorMessages.saveFailed }] }).$, [en.errorMessages.saveFailed as string]);
  });

  it("should render Welsh content and have matching keys", () => {
    const { $ } = renderCheck("add", cy);

    expect($("h1").text().trim()).toBe(cy.check.heading);
    expect($("form button").text().trim()).toBe(cy.submitButton);
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(updateCy).sort()).toEqual(Object.keys(updateEn).sort());
  });
});
