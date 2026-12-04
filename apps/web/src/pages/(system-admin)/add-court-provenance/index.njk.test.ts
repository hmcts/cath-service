import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildLocationTypeRadios, buildProvenanceRadios } from "@hmcts/system-admin-pages";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en as updateEn } from "../update-court-provenance/en.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/add-court-provenance/index.njk";
const EMPTY_DATA = { addReference: "", provenance: "", provenanceLocationId: "", provenanceLocationType: "" };
const EXISTING = [
  {
    locationReferenceId: "ref-1",
    provenance: "SNL",
    provenanceLocationId: "1",
    provenanceLocationType: "VENUE",
    provenanceName: "SNL",
    locationTypeName: "Venue",
    isRemoved: false,
    removeLabel: "Remove SNL reference 1"
  },
  {
    locationReferenceId: "ref-2",
    provenance: "PDDA",
    provenanceLocationId: "2",
    provenanceLocationType: "REGION",
    provenanceName: "PDDA",
    locationTypeName: "Region",
    isRemoved: true,
    removeLabel: "Remove PDDA reference 2"
  }
];

let env: nunjucks.Environment;

function renderPage(overrides: Record<string, unknown> = {}, t: typeof en = en) {
  const data = (overrides.data as typeof EMPTY_DATA) ?? EMPTY_DATA;
  return render(env, TEMPLATE, {
    t,
    mode: "add",
    existingReferences: [],
    data,
    provenanceItems: buildProvenanceRadios(data.provenance, t),
    locationTypeItems: buildLocationTypeRadios(data.provenanceLocationType, t),
    fieldErrors: {},
    backLink: "/add-court-sub-jurisdictions",
    ...overrides
  });
}

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("add-court-provenance template", () => {
  it("should ask the yes or no question as the page heading in add mode", () => {
    const { $ } = renderPage();

    expect($("h1")).toHaveLength(1);
    expect($("legend h1").text().trim()).toBe(en.provenance.addReferenceQuestion);
    expect($("input[name='addReference']")).toHaveLength(2);
    expect($("input#addReference").attr("value")).toBe("yes");
    expect($("input[name='addReference']:checked")).toHaveLength(0);
  });

  it("should put the reference fields inside the yes conditional", () => {
    const { $ } = renderPage();

    const conditional = $("#conditional-addReference");
    expect(conditional).toHaveLength(1);
    expect(conditional.find("input[name='provenance']")).toHaveLength(4);
    expect(conditional.find("input#provenanceLocationId")).toHaveLength(1);
    expect(conditional.find("input[name='provenanceLocationType']")).toHaveLength(4);
    expect(conditional.find("input#provenance").attr("value")).toBe("SNL");
  });

  it("should render the radios from both allowed lists", () => {
    const { $ } = renderPage();

    const provenances = $("input[name='provenance']")
      .map((_, el) => $(el).attr("value"))
      .get();
    const types = $("input[name='provenanceLocationType']")
      .map((_, el) => $(el).attr("value"))
      .get();
    expect(provenances).toEqual(["SNL", "COMMON_PLATFORM", "CP_CATH", "PDDA"]);
    expect(types).toEqual(["VENUE", "REGION", "OWNING_HEARING_LOCATION", "NATIONAL"]);
  });

  it("should label the radios with names and show the code as hint text", () => {
    const { $ } = renderPage();

    expect($("label[for='provenance-2']").text().trim()).toBe("Common Platform");
    expect($("#provenance-2-item-hint").text().trim()).toBe("COMMON_PLATFORM");
    expect($("label[for='provenanceLocationType-3']").text().trim()).toBe("Owning hearing location");
    expect($("#provenanceLocationType-3-item-hint").text().trim()).toBe("OWNING_HEARING_LOCATION");
    expect($("#provenance-item-hint")).toHaveLength(0);
  });

  it("should pre-fill a yes answer and its reference", () => {
    const { $ } = renderPage({ data: { addReference: "yes", provenance: "PDDA", provenanceLocationId: "77", provenanceLocationType: "NATIONAL" } });

    expect($("input[name='addReference'][value='yes']").attr("checked")).toBeDefined();
    expect($("input[name='provenance'][value='PDDA']").attr("checked")).toBeDefined();
    expect($("#provenanceLocationId").attr("value")).toBe("77");
    expect($("input[name='provenanceLocationType'][value='NATIONAL']").attr("checked")).toBeDefined();
  });

  it("should not show the existing references table in add mode", () => {
    const { $ } = renderPage({ existingReferences: EXISTING });

    expect($("table")).toHaveLength(0);
  });

  it("should not render errors when there are none", () => {
    const { $ } = renderPage();

    assertNoErrors($);
  });

  it("should render the question error and the reference field errors", () => {
    const { $ } = renderPage({
      errors: [
        { text: "Select a provenance", href: "#provenance" },
        { text: "This provenance reference is already used by Cardiff", href: "#provenanceLocationId" }
      ],
      fieldErrors: { provenance: { text: "Select a provenance" }, provenanceLocationId: { text: "This provenance reference is already used by Cardiff" } },
      data: { addReference: "yes", provenance: "", provenanceLocationId: "104", provenanceLocationType: "" }
    });

    assertErrorSummary($, ["Select a provenance", "This provenance reference is already used by Cardiff"]);
    expect($("#provenance-error").text()).toContain("Select a provenance");
    expect($("#provenanceLocationId-error").text()).toContain("already used by Cardiff");
  });

  it("should render the question error", () => {
    const { $ } = renderPage({
      errors: [{ text: en.errorMessages.addReferenceRequired as string, href: "#addReference" }],
      fieldErrors: { addReference: { text: en.errorMessages.addReferenceRequired } }
    });

    expect($("#addReference-error").text()).toContain(en.errorMessages.addReferenceRequired as string);
  });

  it("should show the existing references with labelled remove checkboxes in update mode", () => {
    const { $ } = renderPage({ mode: "update", existingReferences: EXISTING }, updateEn);

    expect($("h1").text().trim()).toBe(updateEn.pageTitle);
    expect($("legend").first().text().trim()).toBe(updateEn.provenance.addNewReferenceQuestion);
    expect($("table tbody tr")).toHaveLength(2);
    const checkbox = $("input#removeReferenceIds-2");
    expect(checkbox.attr("name")).toBe("removeReferenceIds");
    expect(checkbox.attr("value")).toBe("ref-2");
    expect(checkbox.attr("checked")).toBeDefined();
    expect($("input#removeReferenceIds-1").attr("checked")).toBeUndefined();
    expect($("label[for='removeReferenceIds-1']").text().trim()).toBe("Remove SNL reference 1");
    const firstRowCells = $("table tbody tr")
      .first()
      .find("td")
      .map((_, el) => $(el).text().trim())
      .get();
    expect(firstRowCells.slice(0, 3)).toEqual(["SNL", "1", "Venue"]);
  });

  it("should say the court has no references in update mode when there are none", () => {
    const { $ } = renderPage({ mode: "update" }, updateEn);

    expect($("table")).toHaveLength(0);
    expect($("p.govuk-body").text()).toContain(updateEn.provenance.noExistingReferences);
  });

  it("should render Welsh content and have matching keys", () => {
    const { $ } = renderPage({}, cy);

    expect($("legend h1").text().trim()).toBe(cy.provenance.addReferenceQuestion);
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
  });
});
