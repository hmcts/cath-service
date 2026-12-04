import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy as updateCy } from "../update-court-details/cy.js";
import { en as updateEn } from "../update-court-details/en.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/add-court-details/index.njk";
const EMPTY_DATA = { locationIdInput: "", name: "", welshName: "", email: "", contactNo: "" };

let env: nunjucks.Environment;

function renderDetails(overrides: Record<string, unknown> = {}, t: typeof en = en) {
  return render(env, TEMPLATE, {
    t,
    mode: "add",
    heading: t.heading(""),
    locationIdHint: t.details.locationIdHint(389),
    data: EMPTY_DATA,
    fieldErrors: {},
    backLink: "/reference-data",
    ...overrides
  });
}

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("add-court-details template", () => {
  it("should render the location ID input with the highest-ID hint in add mode", () => {
    const { $ } = renderDetails();

    expect($("h1").text().trim()).toBe("Add a court or tribunal");
    expect($("input#locationId")).toHaveLength(1);
    expect($("input#locationId").attr("inputmode")).toBe("numeric");
    expect($("#locationId-hint").text().trim()).toBe("The highest location ID in use is 389");
    expect($(".govuk-back-link").attr("href")).toBe("/reference-data");
  });

  it("should render every field with the right input types", () => {
    const { $ } = renderDetails();

    expect($("input#name")).toHaveLength(1);
    expect($("input#welshName")).toHaveLength(1);
    expect($("input#email").attr("type")).toBe("email");
    expect($("input#email").attr("autocomplete")).toBe("off");
    expect($("input#contactNo").attr("autocomplete")).toBe("off");
    expect($("input#contactNo").attr("type")).toBe("tel");
    expect($("form").attr("novalidate")).toBeDefined();
    expect($("input[name='change']")).toHaveLength(0);
  });

  it("should show the location ID as text, not an input, in update mode", () => {
    const { $ } = renderDetails({ mode: "update", heading: updateEn.heading("Newport Court"), locationId: 390, backLink: "/update-court-search" }, updateEn);

    expect($("h1").text().trim()).toBe("Update Newport Court");
    expect($("input#locationId")).toHaveLength(0);
    expect($(".govuk-summary-list__value").text().trim()).toBe("390");
  });

  it("should keep the entered values", () => {
    const { $ } = renderDetails({ data: { locationIdInput: "12a", name: "Newport", welshName: "Casnewydd", email: "x@y.com", contactNo: "0123" } });

    expect($("#locationId").attr("value")).toBe("12a");
    expect($("#name").attr("value")).toBe("Newport");
    expect($("#welshName").attr("value")).toBe("Casnewydd");
    expect($("#email").attr("value")).toBe("x@y.com");
    expect($("#contactNo").attr("value")).toBe("0123");
  });

  it("should not render the error summary without errors", () => {
    const { $ } = renderDetails();

    assertNoErrors($);
  });

  it("should render the error summary and field errors", () => {
    const { $ } = renderDetails({
      errors: [
        { text: "Location ID 1 is already used by Cardiff", href: "#locationId" },
        { text: "Enter the court or tribunal name", href: "#name" }
      ],
      fieldErrors: { locationId: { text: "Location ID 1 is already used by Cardiff" }, name: { text: "Enter the court or tribunal name" } }
    });

    assertErrorSummary($, ["Location ID 1 is already used by Cardiff", "Enter the court or tribunal name"]);
    expect($(".govuk-error-summary a").first().attr("href")).toBe("#locationId");
    expect($("#locationId-error").text()).toContain("Location ID 1 is already used by Cardiff");
    expect($("#name-error").text()).toContain("Enter the court or tribunal name");
    expect($("#welshName-error")).toHaveLength(0);
  });

  it("should keep the change flag when changing an answer", () => {
    const { $ } = renderDetails({ isChanging: true, backLink: "/add-court-check" });

    expect($("input[name='change']").attr("value")).toBe("true");
    expect($(".govuk-back-link").attr("href")).toBe("/add-court-check");
  });

  it("should render Welsh content", () => {
    const { $ } = renderDetails({ heading: cy.heading(""), locationIdHint: cy.details.locationIdHint(389) }, cy);

    expect($("h1").text().trim()).toBe(cy.heading(""));
    expect($("label[for='name']").text().trim()).toBe(cy.details.nameLabel);
    expect($("button.govuk-button").text().trim()).toBe(cy.continueButton);
  });

  it("should have matching English and Welsh keys for both modes", () => {
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(updateCy).sort()).toEqual(Object.keys(updateEn).sort());
  });
});
