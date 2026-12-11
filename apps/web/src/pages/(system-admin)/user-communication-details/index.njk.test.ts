import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/user-communication-details/index.njk";

const TYPE_ITEMS = [
  { value: "ALL_USERS", text: "All users" },
  { value: "USER_ROLE", text: "Users with a specific role" },
  { value: "USER_PROVENANCE", text: "Users from a specific sign-in provider" },
  { value: "VENUE", text: "Users viewing a specific court or tribunal" },
  { value: "JURISDICTION", text: "Users viewing courts in a specific jurisdiction" }
];

function buildValues(overrides = {}) {
  return {
    communicationType: "",
    message: "",
    welshMessage: "",
    userRoles: [],
    userProvenances: [],
    locationIds: "",
    subJurisdictionIds: [],
    ...overrides
  };
}

function renderForm(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    t: locale,
    back: "Back",
    title: locale.addTitle,
    isChange: false,
    values: buildValues(),
    typeItems: TYPE_ITEMS,
    roleItems: [
      { value: "VERIFIED", text: "Verified media user" },
      { value: "SYSTEM_ADMIN", text: "System admin" }
    ],
    provenanceItems: [
      { value: "CFT_IDAM", text: "CFT IdAM" },
      { value: "SSO", text: "Single sign-on (SSO)" }
    ],
    subJurisdictionItems: [
      { value: "3", text: "Civil Court" },
      { value: "7", text: "Family Court" }
    ],
    maxMessageLength: 1000,
    fieldErrors: {},
    ...overrides
  });
}

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("user-communication-details template", () => {
  it("should have matching English and Welsh locale keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    expect(Object.keys(en.errorMessages).sort()).toEqual(Object.keys(cy.errorMessages).sort());
    expect(Object.keys(en.characterCount).sort()).toEqual(Object.keys(cy.characterCount).sort());
  });

  it("should render the add heading, a radio per type and the add button", () => {
    const { $ } = renderForm();

    expect($("h1").text().trim()).toBe(en.addTitle);
    expect($("input[name='communicationType']")).toHaveLength(TYPE_ITEMS.length);
    expect($("input[name='communicationType']:checked")).toHaveLength(0);
    expect($("form button").text().trim()).toBe(en.addButton);
    expect($("form a.govuk-link").attr("href")).toBe("/user-communication-management");
    expect($(".govuk-back-link").attr("href")).toBe("/user-communication-management");
    assertNoErrors($);
  });

  it("should point the first radio at the communicationType id used by error links", () => {
    const { $ } = renderForm();

    expect($("input#communicationType").attr("value")).toBe("ALL_USERS");
  });

  it("should reveal the matching target input under each targeted type", () => {
    const { $ } = renderForm();

    const conditionalFor = (value: string) => {
      const target = $(`input[name='communicationType'][value='${value}']`).attr("data-aria-controls");
      return target ? $(`#${target}`) : $();
    };

    expect($("input[name='communicationType'][value='ALL_USERS']").attr("data-aria-controls")).toBeUndefined();
    expect(conditionalFor("USER_ROLE").find("input[name='userRoles']")).toHaveLength(2);
    expect(conditionalFor("USER_PROVENANCE").find("input[name='userProvenances']")).toHaveLength(2);
    expect(conditionalFor("VENUE").find("input#locationIds")).toHaveLength(1);
    expect(conditionalFor("VENUE").find("#locationIds-hint").text().trim()).toBe(en.locationIdsHint);
    expect(conditionalFor("JURISDICTION").find("input[name='subJurisdictionIds']")).toHaveLength(2);
  });

  it("should render both messages as character counts limited to 1,000 characters", () => {
    const { $ } = renderForm();

    expect($("textarea#message")).toHaveLength(1);
    expect($("textarea#welshMessage")).toHaveLength(1);
    expect($("[data-module='govuk-character-count'][data-maxlength='1000']")).toHaveLength(2);
    expect($("label[for='message']").text().trim()).toBe(en.messageLabel);
    expect($("label[for='welshMessage']").text().trim()).toBe(en.welshMessageLabel);
    expect($("#welshMessage-hint").text().trim()).toBe(en.welshMessageHint);
  });

  it("should prefill the change form and use the change heading and button", () => {
    const { $ } = renderForm({
      title: en.changeTitle,
      isChange: true,
      values: buildValues({
        communicationType: "VENUE",
        locationIds: "12, 34",
        userRoles: ["SYSTEM_ADMIN"],
        subJurisdictionIds: ["7"],
        message: "Court closed",
        welshMessage: "Llys ar gau"
      })
    });

    expect($("h1").text().trim()).toBe(en.changeTitle);
    expect($("form button").text().trim()).toBe(en.changeButton);
    expect($("input[name='communicationType']:checked").attr("value")).toBe("VENUE");
    expect($("input#locationIds").attr("value")).toBe("12, 34");
    expect($("input[name='userRoles']:checked").attr("value")).toBe("SYSTEM_ADMIN");
    expect($("input[name='subJurisdictionIds']:checked").attr("value")).toBe("7");
    expect($("textarea#message").text()).toBe("Court closed");
    expect($("textarea#welshMessage").text()).toBe("Llys ar gau");
  });

  it("should render the error summary and inline errors", () => {
    const { $ } = renderForm({
      values: buildValues({ communicationType: "VENUE", locationIds: "abc" }),
      errors: [
        { text: en.errorMessages.locationsInvalid, href: "#locationIds" },
        { text: en.errorMessages.messageRequired, href: "#message" }
      ],
      fieldErrors: { locationIds: { text: en.errorMessages.locationsInvalid }, message: { text: en.errorMessages.messageRequired } }
    });

    assertErrorSummary($, [en.errorMessages.locationsInvalid, en.errorMessages.messageRequired]);
    expect($(".govuk-error-summary a").eq(0).attr("href")).toBe("#locationIds");
    expect($("#locationIds-error").text()).toContain(en.errorMessages.locationsInvalid);
    expect($("#message-error").text()).toContain(en.errorMessages.messageRequired);
    expect($("input#locationIds").attr("value")).toBe("abc");
  });

  it("should escape a submitted message", () => {
    const { $ } = renderForm({ values: buildValues({ message: "<script>alert(1)</script>" }) });

    expect($("script:contains('alert(1)')")).toHaveLength(0);
    expect($("textarea#message").text()).toBe("<script>alert(1)</script>");
  });

  it("should render Welsh content when the cy locale is used", () => {
    const { $ } = renderForm({}, cy);

    expect($("h1").text().trim()).toBe(cy.addTitle);
    expect($("legend").first().text().trim()).toBe(cy.typeLegend);
    expect($("form button").text().trim()).toBe(cy.addButton);
    expect($("[data-module='govuk-character-count']").first().attr("data-i18n.characters-under-limit.other")).toBe(cy.characterCount.underLimit.other);
  });
});
