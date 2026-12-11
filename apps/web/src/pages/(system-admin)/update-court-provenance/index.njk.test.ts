import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/update-court-provenance/index.njk";
const COLUMN = { provenance: 0, provenanceLocationId: 1, locationType: 2, action: 3 };

function buildRow(overrides: Record<string, string> = {}) {
  return {
    provenanceName: "SNL",
    provenanceLocationId: "1",
    locationTypeName: "Venue",
    removeHiddenText: "SNL reference 1",
    removeAction: "remove-reference",
    removeField: "locationReferenceId",
    removeValue: "ref-1",
    ...overrides
  };
}

let env: nunjucks.Environment;

function renderList(overrides: Record<string, unknown> = {}, t: typeof en = en) {
  return render(env, TEMPLATE, {
    t,
    references: [buildRow()],
    addAnotherHref: "/update-court-add-provenance",
    backLink: "/update-court-sub-jurisdictions",
    ...overrides
  });
}

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("update-court-provenance template", () => {
  it("should show the heading and a row per reference with no yes or no question", () => {
    const { $ } = renderList({
      references: [
        buildRow(),
        buildRow({
          provenanceName: "PDDA",
          provenanceLocationId: "77",
          locationTypeName: "National",
          removeAction: "remove-new-reference",
          removeField: "newReferenceIndex",
          removeValue: "0"
        })
      ]
    });

    expect($("h1").text().trim()).toBe(en.pageTitle);
    expect($(".govuk-caption-l")).toHaveLength(0);
    expect($("input[name='addReference']")).toHaveLength(0);
    expect($("input[type='checkbox']")).toHaveLength(0);
    expect($("table#provenance-references tbody tr")).toHaveLength(2);
    const cells = $("table tbody tr").last().find("td");
    expect(cells.eq(COLUMN.provenance).text().trim()).toBe("PDDA");
    expect(cells.eq(COLUMN.provenanceLocationId).text().trim()).toBe("77");
    expect(cells.eq(COLUMN.locationType).text().trim()).toBe("National");
    expect($("table thead th").eq(COLUMN.action).text().trim()).toBe(en.provenance.actionsColumn);
  });

  it("should give each row its own Remove form posting what that row needs", () => {
    const { $ } = renderList({
      references: [
        buildRow(),
        buildRow({ removeAction: "remove-new-reference", removeField: "newReferenceIndex", removeValue: "0", removeHiddenText: "PDDA reference 77" })
      ]
    });

    const existingForm = $("table tbody tr").first().find("td").eq(COLUMN.action).find("form");
    expect(existingForm.attr("method")).toBe("post");
    expect(existingForm.find("input[name='action']").attr("value")).toBe("remove-reference");
    expect(existingForm.find("input[name='locationReferenceId']").attr("value")).toBe("ref-1");
    const newForm = $("table tbody tr").last().find("form");
    expect(newForm.find("input[name='action']").attr("value")).toBe("remove-new-reference");
    expect(newForm.find("input[name='newReferenceIndex']").attr("value")).toBe("0");
    const removeButton = newForm.find("button.app-link-button");
    expect(removeButton.attr("type")).toBe("submit");
    expect(removeButton.text().replace(/\s+/g, " ").trim()).toBe("Remove PDDA reference 77");
    expect(removeButton.find(".govuk-visually-hidden").text().trim()).toBe("PDDA reference 77");
  });

  it("should show the Add another provenance button as a link and a separate Continue form", () => {
    const { $ } = renderList();

    const addAnother = $("a.govuk-button--secondary");
    expect(addAnother.text().trim()).toBe(en.provenance.addAnother);
    expect(addAnother.attr("href")).toBe("/update-court-add-provenance");
    expect(addAnother.parents("form")).toHaveLength(0);
    const continueForm = $("form").last();
    expect(continueForm.find("button").text().trim()).toBe(en.continueButton);
    expect(continueForm.find("input[name='action']")).toHaveLength(0);
  });

  it("should keep the change flag on every form only when changing an answer", () => {
    expect(renderList().$("input[name='change']")).toHaveLength(0);
    expect(renderList({ isChanging: true }).$("input[name='change']")).toHaveLength(2);
  });

  it("should say the court has no references when there are none", () => {
    const { $ } = renderList({ references: [] });

    expect($("table")).toHaveLength(0);
    expect($("#provenance-references").text().trim()).toBe(en.provenance.noExistingReferences);
    expect($("a.govuk-button--secondary")).toHaveLength(1);
  });

  it("should render errors sent back from the check page linked to the references", () => {
    expect(renderList().$(".govuk-error-summary")).toHaveLength(0);
    assertNoErrors(renderList().$);

    const { $ } = renderList({ errors: [{ text: "This provenance reference is already used by Cardiff", href: "#provenance-references" }] });

    assertErrorSummary($, ["This provenance reference is already used by Cardiff"]);
    expect($(".govuk-error-summary a").attr("href")).toBe("#provenance-references");
  });

  it("should render Welsh content and have matching keys", () => {
    const { $ } = renderList({}, cy);

    expect($("h1").text().trim()).toBe(cy.pageTitle);
    expect($("a.govuk-button--secondary").text().trim()).toBe(cy.provenance.addAnother);
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
  });
});
