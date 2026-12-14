import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-reverse-users-confirm/index.njk";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function rows(locale: typeof en | typeof cy, isReady: boolean) {
  const base = [
    { key: { text: locale.selection.recordsSelected }, value: { text: "All records" } },
    { key: { text: locale.selection.users }, value: { text: "5" } },
    { key: { text: locale.selection.subscriptions }, value: { text: "9" } }
  ];
  return isReady
    ? [
        ...base,
        { key: { text: locale.selection.wouldWrite }, value: { text: locale.selection.fromDryRun(2, 4, "1 December 2026 at 10:00", "dry@example.com") } }
      ]
    : base;
}

function renderReady(locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, { ...locale, lngParam: locale === cy ? "?lng=cy" : "", selectionRows: rows(locale, true), isReady: true });
}

function renderBlocked(reason: keyof typeof en.gate, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    lngParam: locale === cy ? "?lng=cy" : "",
    selectionRows: rows(locale, false),
    isReady: false,
    blockedText: locale.gate[reason]
  });
}

describe("migration-reverse-users-confirm template", () => {
  it("should show the selection, the dry run's figure, the warning text and Confirm and Cancel when ready", () => {
    const { $ } = renderReady();

    expect($("h1").text()).toContain(en.pageTitle);
    expect($("#selection .govuk-summary-list__row")).toHaveLength(4);
    expect($("#selection").text()).toContain("2 users and 4 subscriptions, from the dry run at 1 December 2026 at 10:00 by dry@example.com");
    expect($("#confirm-warning.govuk-warning-text").text()).toContain(en.warning);
    const buttons = $('form[action="/migration-reverse-users-confirm"] button');
    expect(buttons).toHaveLength(2);
    expect(buttons.eq(0).attr("value")).toBe("confirm");
    expect(buttons.eq(0).hasClass("govuk-button--warning")).toBe(true);
    expect(buttons.eq(0).text()).toContain(en.confirmButton);
    expect(buttons.eq(1).attr("value")).toBe("cancel");
    expect($("#dry-run-needed")).toHaveLength(0);
    expect($('a.govuk-back-link[href="/migration-reverse-users"]').text()).toBe(en.back);
  });

  it.each(["NO_MATCHING_DRY_RUN", "DRY_RUN_TOO_OLD", "MIGRATION_SINCE"] as const)(
    "should show the %s reason and a link to run a dry run, with no Confirm button and no warning",
    (reason) => {
      const { $ } = renderBlocked(reason);

      expect($("#dry-run-needed").text()).toContain(en.gate[reason]);
      expect($('#dry-run-needed a#run-dry-run-link[href="/migration-reverse-users"]').text()).toBe(en.gate.backLink);
      expect($("form")).toHaveLength(0);
      expect($("button")).toHaveLength(0);
      expect($("#confirm-warning")).toHaveLength(0);
      expect($("#selection .govuk-summary-list__row")).toHaveLength(3);
      expect($("#selection").text()).not.toContain(en.selection.wouldWrite);
    }
  );

  it("should keep the language on the dry run link in Welsh", () => {
    const { $ } = renderBlocked("NO_MATCHING_DRY_RUN", cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($('a#run-dry-run-link[href="/migration-reverse-users?lng=cy"]').text()).toBe(cy.gate.backLink);
    expect($("#dry-run-needed").text()).toContain(cy.gate.NO_MATCHING_DRY_RUN);
  });

  it("should render the ready state in Welsh, keeping the language on the form", () => {
    const { $ } = renderReady(cy);

    expect($('form[action="/migration-reverse-users-confirm?lng=cy"]')).toHaveLength(1);
    expect($("button").eq(1).text()).toContain("Canslo");
    expect($("#confirm-warning").text()).toContain(cy.warning);
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    expect(Object.keys(en.gate).sort()).toEqual(Object.keys(cy.gate).sort());
    expect(Object.keys(en.selection).sort()).toEqual(Object.keys(cy.selection).sort());
  });
});
