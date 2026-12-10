import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildLocationTypeRadios, buildProvenanceRadios } from "@hmcts/system-admin-pages";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en as updateEn } from "../update-court-add-provenance/en.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/add-court-provenance/index.njk";
const EMPTY_DATA = { provenance: "", provenanceLocationId: "", provenanceLocationType: "" };

let env: nunjucks.Environment;

function renderPage(overrides: Record<string, unknown> = {}, t: typeof en = en) {
  const data = (overrides.data as typeof EMPTY_DATA) ?? EMPTY_DATA;
  return render(env, TEMPLATE, {
    t,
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
  it("should show the reference fields under the page heading with no yes or no question", () => {
    const { $ } = renderPage();

    expect($("h1")).toHaveLength(1);
    expect($("h1").text().trim()).toBe(en.pageTitle);
    expect($(".govuk-caption-l")).toHaveLength(0);
    expect($("input[name='addReference']")).toHaveLength(0);
    expect($("input[name='provenance']")).toHaveLength(4);
    expect($("input#provenanceLocationId")).toHaveLength(1);
    expect($("input[name='provenanceLocationType']")).toHaveLength(4);
    expect($("input#provenance").attr("value")).toBe("SNL");
    expect($("table")).toHaveLength(0);
  });

  it("should show no caption when adding another reference to a court", () => {
    const { $ } = renderPage({ backLink: "/update-court-provenance" }, updateEn);

    expect($(".govuk-caption-l")).toHaveLength(0);
    expect($("h1").text().trim()).toBe(updateEn.pageTitle);
    expect($(".govuk-back-link").attr("href")).toBe("/update-court-provenance");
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

  it("should label the radios with names and show no hints", () => {
    const { $ } = renderPage();

    expect($("label[for='provenance-2']").text().trim()).toBe("Common Platform");
    expect($("label[for='provenanceLocationType-3']").text().trim()).toBe("Owning hearing location");
    expect($(".govuk-hint")).toHaveLength(0);
    expect($("#provenanceLocationId").attr("aria-describedby")).toBeUndefined();
  });

  it("should pre-fill a previous reference", () => {
    const { $ } = renderPage({ data: { provenance: "PDDA", provenanceLocationId: "77", provenanceLocationType: "NATIONAL" } });

    expect($("input[name='provenance'][value='PDDA']").attr("checked")).toBeDefined();
    expect($("#provenanceLocationId").attr("value")).toBe("77");
    expect($("input[name='provenanceLocationType'][value='NATIONAL']").attr("checked")).toBeDefined();
  });

  it("should keep the change flag only when changing an answer", () => {
    expect(renderPage().$("input[name='change']")).toHaveLength(0);
    expect(renderPage({ isChanging: true }).$("input[name='change']").attr("value")).toBe("true");
  });

  it("should not render errors when there are none", () => {
    const { $ } = renderPage();

    assertNoErrors($);
  });

  it("should render the reference field errors", () => {
    const { $ } = renderPage({
      errors: [
        { text: "Select a provenance", href: "#provenance" },
        { text: "This provenance reference is already used by Cardiff", href: "#provenanceLocationId" }
      ],
      fieldErrors: { provenance: { text: "Select a provenance" }, provenanceLocationId: { text: "This provenance reference is already used by Cardiff" } },
      data: { provenance: "", provenanceLocationId: "104", provenanceLocationType: "" }
    });

    assertErrorSummary($, ["Select a provenance", "This provenance reference is already used by Cardiff"]);
    expect($("#provenance-error").text()).toContain("Select a provenance");
    expect($("#provenanceLocationId-error").text()).toContain("already used by Cardiff");
  });

  it("should render Welsh content and have matching keys", () => {
    const { $ } = renderPage({}, cy);

    expect($("h1").text().trim()).toBe(cy.pageTitle);
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
  });
});
