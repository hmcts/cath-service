import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/user-communication-delete/index.njk";
const ROW = { type: 0, targets: 1, message: 2, welshMessage: 3 };

function buildCommunication(overrides = {}) {
  return {
    type: "Users viewing a specific court or tribunal",
    targets: ["Test Court", "Other Court"],
    message: "Court closed",
    welshMessage: "Llys ar gau",
    ...overrides
  };
}

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, { ...locale, t: locale, back: "Back", communication: buildCommunication(), ...overrides });
}

function summaryValue($: ReturnType<typeof renderPage>["$"], row: number) {
  return $("#communication-summary .govuk-summary-list__row").eq(row).find(".govuk-summary-list__value");
}

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("user-communication-delete template", () => {
  it("should have matching English and Welsh locale keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
  });

  it("should ask the question as the page heading with yes and no options", () => {
    const { $ } = renderPage();

    expect($("h1").text().trim()).toBe(en.title);
    expect($("legend").text().trim()).toBe(en.title);
    expect($("legend").hasClass("govuk-visually-hidden")).toBe(true);
    expect(
      $("input[name='confirmation']")
        .map((_, el) => $(el).attr("value"))
        .get()
    ).toEqual(["yes", "no"]);
    expect($("input#confirmation").attr("value")).toBe("yes");
    assertNoErrors($);
  });

  it("should summarise the communication", () => {
    const { $ } = renderPage();

    const keys = $("#communication-summary .govuk-summary-list__key")
      .map((_, el) => $(el).text().trim())
      .get();
    expect(keys).toEqual([en.typeLabel, en.targetsLabel, en.messageLabel, en.welshMessageLabel]);
    expect(summaryValue($, ROW.type).text().trim()).toBe("Users viewing a specific court or tribunal");
    expect(
      summaryValue($, ROW.targets)
        .find("li")
        .map((_, el) => $(el).text().trim())
        .get()
    ).toEqual(["Test Court", "Other Court"]);
    expect(summaryValue($, ROW.message).text().trim()).toBe("Court closed");
    expect(summaryValue($, ROW.welshMessage).text().trim()).toBe("Llys ar gau");
  });

  it("should show everyone and none when there are no targets or Welsh message", () => {
    const { $ } = renderPage({ communication: buildCommunication({ targets: [], welshMessage: null }) });

    expect(summaryValue($, ROW.targets).text().trim()).toBe(en.allUsersTarget);
    expect(summaryValue($, ROW.welshMessage).text().trim()).toBe(en.noWelshMessage);
  });

  it("should escape HTML in the message", () => {
    const { $ } = renderPage({ communication: buildCommunication({ message: "<script>alert(1)</script>" }) });

    expect($("script:contains('alert(1)')")).toHaveLength(0);
    expect(summaryValue($, ROW.message).text().trim()).toBe("<script>alert(1)</script>");
  });

  it("should show the error summary and inline error when nothing was selected", () => {
    const { $ } = renderPage({
      errors: [{ text: en.noSelectionError, href: "#confirmation" }],
      radioError: { text: en.noSelectionError }
    });

    assertErrorSummary($, [en.noSelectionError]);
    expect($("#confirmation-error").text()).toContain(en.noSelectionError);
  });

  it("should render Welsh content when the cy locale is used", () => {
    const { $ } = renderPage({}, cy);

    expect($("h1").text().trim()).toBe(cy.title);
    expect($("label[for='confirmation']").text().trim()).toBe(cy.yesOption);
    expect($("form button").text().trim()).toBe(cy.continueButton);
  });
});
