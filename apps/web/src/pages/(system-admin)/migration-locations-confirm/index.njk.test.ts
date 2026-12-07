import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-locations-confirm/index.njk";
const DRY_RUN_ID = "0b0f3a7e-6a3c-4d43-9b1e-2f6f1a1c2d3e";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function renderPage(overrides = {}, locale: typeof en | typeof cy = en) {
  const lngParam = locale === cy ? "?lng=cy" : "";
  return render(env, TEMPLATE, {
    ...locale,
    lngParam,
    dryRunId: DRY_RUN_ID,
    countRows: [{ key: { text: locale.counts.added }, value: { text: "280" } }],
    movedRows: [{ key: { text: locale.moved.artefacts }, value: { text: "40" } }],
    cancelHref: `/migration-locations${lngParam}`,
    ...overrides
  });
}

describe("migration-locations-confirm template", () => {
  it("should ask for confirmation and show both summary lists and the warning", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toBe(en.pageTitle);
    expect(
      $("main h2.govuk-heading-m")
        .map((_i, heading) => $(heading).text())
        .get()
    ).toEqual([en.locationsHeading, en.movedHeading]);
    expect($("#location-counts .govuk-summary-list__value").text().trim()).toBe("280");
    expect($("#moved-records .govuk-summary-list__key").text().trim()).toBe(en.moved.artefacts);
    expect($("#migration-warning .govuk-warning-text__text").text()).toContain(en.warning);
    assertNoErrors($);
  });

  it("should post the dry run ID with a Start migration button and offer Cancel", () => {
    const { $ } = renderPage();

    expect($('form[method="post"] input[type="hidden"][name="dryRunId"]').val()).toBe(DRY_RUN_ID);
    expect($("form button#start-migration.govuk-button--warning").text().trim()).toBe(en.startMigrationButton);
    expect($('a#cancel[href="/migration-locations"]').text()).toBe(en.cancel);
    expect($('a.govuk-back-link[href="/migration-locations"]')).toHaveLength(1);
  });

  it("should show the error summary before the heading and only a link back when the dry run is out of date", () => {
    const { $ } = renderPage({ dryRunId: null, countRows: [], movedRows: [], errors: [{ text: en.rejections.staleDryRun, href: "#return-link" }] });

    assertErrorSummary($, [en.rejections.staleDryRun]);
    expect($(".govuk-error-summary").nextAll("h1")).toHaveLength(1);
    expect($("form")).toHaveLength(0);
    expect($("#return-link").text()).toBe(en.returnLink);
    expect($("title").text().trim().startsWith(`${en.errorPrefix} ${en.pageTitle} - `)).toBe(true);
  });

  it("should render Welsh content and keep the language on links", () => {
    const { $ } = renderPage({}, cy);

    expect($("h1").text()).toBe(cy.pageTitle);
    expect($('a#cancel[href="/migration-locations?lng=cy"]').text()).toBe(cy.cancel);
  });

  it("should have the same keys in English and Welsh, with every Welsh value awaiting translation", () => {
    const keysOf = (value: object): string[] =>
      Object.entries(value).flatMap(([key, nested]) => (typeof nested === "object" ? keysOf(nested).map((child) => `${key}.${child}`) : [key]));
    const valuesOf = (value: object): string[] => Object.values(value).flatMap((nested) => (typeof nested === "object" ? valuesOf(nested) : [nested]));

    expect(keysOf(cy).sort()).toEqual(keysOf(en).sort());
    expect(valuesOf(cy).every((value) => value.startsWith("[WELSH TRANSLATION REQUIRED: '"))).toBe(true);
  });
});
