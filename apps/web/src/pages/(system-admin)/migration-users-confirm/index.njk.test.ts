import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-users-confirm/index.njk";
const COLUMN = { channel: 0, searchType: 1, searchValue: 2, description: 3 };

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function rows(values: [string, string][]) {
  return values.map(([key, value]) => ({ key: { text: key }, value: { text: value } }));
}

function buildUser(overrides = {}) {
  return {
    rows: rows([
      [en.user.userId, "pip-1"],
      [en.user.email, "person@example.com"]
    ]),
    subscriptionRows: [[{ text: "EMAIL" }, { text: "LOCATION_ID" }, { text: "1" }, { text: "Oxford" }]],
    ...overrides
  };
}

function renderPage(overrides = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    lngParam: locale === cy ? "?lng=cy" : "",
    selectionRows: rows([
      [locale.selection.usersSelected, "All users"],
      [locale.selection.users, "8"],
      [locale.selection.subscriptions, "12"]
    ]),
    ...overrides
  });
}

describe("migration-users-confirm template", () => {
  it("should show the counts, the warning and Confirm then Cancel", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.pageTitle);
    expect(
      $("#selection .govuk-summary-list__value")
        .map((_, cell) => $(cell).text().trim())
        .get()
    ).toEqual(["All users", "8", "12"]);
    expect($(".govuk-warning-text").text()).toContain(en.warning);
    const buttons = $('form[method="post"][action="/migration-users-confirm"] button');
    expect(buttons.eq(0).attr("value")).toBe("confirm");
    expect(buttons.eq(0).text()).toContain(en.confirmButton);
    expect(buttons.eq(1).attr("value")).toBe("cancel");
    expect($("#og-user")).toHaveLength(0);
    expect($('a.govuk-back-link[href="/migration-users"]')).toHaveLength(1);
    assertNoErrors($);
  });

  it("should preview the individual user and a table of their subscriptions", () => {
    const { $ } = renderPage({ ogUser: buildUser() });

    expect($("#og-user .govuk-summary-list__value").first().text().trim()).toBe("pip-1");
    expect($("#og-subscriptions thead th")).toHaveLength(4);
    const cells = $("#og-subscriptions tbody tr").first().find("td");
    expect(cells.eq(COLUMN.searchType).text()).toBe("LOCATION_ID");
    expect(cells.eq(COLUMN.searchValue).text()).toBe("1");
    expect(cells.eq(COLUMN.description).text()).toBe("Oxford");
    expect($("#og-subscriptions caption").text()).toContain(en.subscriptionsCaption);
  });

  it("should say when the individual user has no subscriptions", () => {
    const { $ } = renderPage({ ogUser: buildUser({ subscriptionRows: [] }) });

    expect($("#og-subscriptions")).toHaveLength(0);
    expect($("#no-subscriptions").text()).toContain(en.noSubscriptions);
  });

  it("should show the unreachable error summary and no confirm button when OG CaTH cannot be counted", () => {
    const { $ } = renderPage({ selectionRows: undefined, errors: [{ text: "OG CaTH could not be reached. Try again later." }] });

    assertErrorSummary($, ["OG CaTH could not be reached. Try again later."]);
    expect($("form")).toHaveLength(0);
    expect($('main a.govuk-link[href="/migration-users"]')).toHaveLength(1);
  });

  it("should render Welsh content and keep the language on the form", () => {
    const { $ } = renderPage({}, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($('form[action="/migration-users-confirm?lng=cy"]')).toHaveLength(1);
    expect($(".govuk-warning-text__icon").text()).toBe("!");
    expect($(".govuk-warning-text .govuk-visually-hidden").text()).toBe(cy.warningIconText);
  });
});
