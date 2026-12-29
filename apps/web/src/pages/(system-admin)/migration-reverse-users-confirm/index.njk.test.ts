import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-reverse-users-confirm/index.njk";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function rows(isReady: boolean) {
  const base = [
    { key: { text: en.selection.recordsSelected }, value: { text: "All records" } },
    { key: { text: en.selection.users }, value: { text: "5" } },
    { key: { text: en.selection.subscriptions }, value: { text: "9" } }
  ];
  return isReady
    ? [...base, { key: { text: en.selection.wouldWrite }, value: { text: en.selection.fromDryRun(2, 4, "1 December 2026 at 10:00", "dry@example.com") } }]
    : base;
}

function renderReady() {
  return render(env, TEMPLATE, { ...en, selectionRows: rows(true), isReady: true });
}

function renderBlocked(reason: keyof typeof en.gate) {
  return render(env, TEMPLATE, { ...en, selectionRows: rows(false), isReady: false, blockedText: en.gate[reason] });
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
});
