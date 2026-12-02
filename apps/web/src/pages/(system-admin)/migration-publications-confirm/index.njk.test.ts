import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-publications-confirm/index.njk";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function rows(values: [string, string][]) {
  return values.map(([key, value]) => ({ key: { text: key }, value: { text: value } }));
}

function buildPublication(overrides = {}) {
  return {
    isExpired: false,
    rows: rows([[en.publication.artefactId, "1b2c3d4e-0000-4000-8000-000000000001"]]),
    mappingErrors: [],
    fileRows: [[{ text: "JSON publication" }, { text: "list.json" }, { text: "2.0 KB", format: "numeric" }]],
    ...overrides
  };
}

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    lngParam: locale === cy ? "?lng=cy" : "",
    selectionRows: rows([
      [locale.selection.publicationsSelected, "All publications"],
      [locale.selection.artefacts, "14"]
    ]),
    ...overrides
  });
}

describe("migration-publications-confirm template", () => {
  it("should show what will be migrated, the generated files note, the warning and the buttons", () => {
    const { $ } = renderPage();

    expect($("h1").text().trim()).toBe(en.pageTitle);
    expect(
      $("#selection .govuk-summary-list__value")
        .map((_, value) => $(value).text().trim())
        .get()
    ).toEqual(["All publications", "14"]);
    expect($("#generated-files-hint").text().trim()).toBe(en.generatedFilesHint);
    expect(en.generatedFilesHint).toContain("not counted");
    expect($(".govuk-warning-text").text()).toContain(en.warning);
    expect($("form").attr("action")).toBe("/migration-publications-confirm");
    expect(
      $("form button")
        .map((_, button) => $(button).attr("value"))
        .get()
    ).toEqual(["confirm", "cancel"]);
    expect($('button[value="confirm"]').hasClass("govuk-button--warning")).toBe(true);
    expect($("#og-publication")).toHaveLength(0);
    assertNoErrors($);
  });

  it("should preview an individual publication with its expected files", () => {
    const { $ } = renderPage({ ogPublication: buildPublication() });

    expect($("#og-publication .govuk-summary-list__value").text()).toContain("1b2c3d4e-0000-4000-8000-000000000001");
    expect(
      $("#og-files tbody tr td")
        .map((_, cell) => $(cell).text().trim())
        .get()
    ).toEqual(["JSON publication", "list.json", "2.0 KB"]);
    expect($("#expired-tag")).toHaveLength(0);
    expect($("#mapping-errors")).toHaveLength(0);
  });

  it("should tag an expired publication and list why it cannot be migrated as it is", () => {
    const { $ } = renderPage({
      ogPublication: buildPublication({ isExpired: true, mappingErrors: ["Location does not exist in AI CaTH: location NoMatch1"] })
    });

    expect($("#expired-tag .govuk-tag").text().trim()).toBe(en.publication.expired);
    expect($("#mapping-errors-heading").text().trim()).toBe(en.mappingErrorsHeading);
    expect($("#mapping-errors li").text().trim()).toBe("Location does not exist in AI CaTH: location NoMatch1");
  });

  it("should say the expected files list only the payload, for an individual publication only", () => {
    expect(renderPage({ ogPublication: buildPublication() }).$("#files-hint").text().trim()).toBe(en.filesHint);
    expect(renderPage().$("#files-hint")).toHaveLength(0);
  });

  it("should render Welsh content and keep the language on links", () => {
    const { $ } = renderPage({}, cy);

    expect($("h1").text().trim()).toBe(cy.pageTitle);
    expect($("form").attr("action")).toBe("/migration-publications-confirm?lng=cy");
    expect($('button[value="cancel"]').text().trim()).toBe("Canslo");
    expect($('a.govuk-back-link[href="/migration-publications?lng=cy"]')).toHaveLength(1);
  });

  it("should have the same content keys in English and Welsh", () => {
    const keyPaths = (value: object, prefix = ""): string[] =>
      Object.entries(value)
        .flatMap(([key, child]) => (typeof child === "object" && child !== null ? keyPaths(child, `${prefix}${key}.`) : [`${prefix}${key}`]))
        .sort();
    expect(keyPaths(cy)).toEqual(keyPaths(en));
  });
});
