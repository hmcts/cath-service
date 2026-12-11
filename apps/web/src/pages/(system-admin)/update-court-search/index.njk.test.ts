import path from "node:path";
import { fileURLToPath } from "node:url";
import { courtMaintenanceCy, courtMaintenanceEn } from "@hmcts/system-admin-pages";
import { assertErrorSummary, assertNoErrors, createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("update-court-search template", () => {
  const TEMPLATE = "(system-admin)/update-court-search/index.njk";

  it("should render the autocomplete search input", () => {
    const { $ } = render(env, TEMPLATE, { t: en, locale: "en" });

    expect($("h1").text().trim()).toBe(en.heading);
    const input = $("input#location-search");
    expect(input.attr("name")).toBe("locationId");
    expect(input.attr("data-autocomplete")).toBe("true");
    expect(input.attr("data-locale")).toBe("en");
    expect(input.attr("data-search-label")).toBe(en.locationNameLabel);
    expect($("label[for='location-search']").text().trim()).toBe(en.searchLabel);
    expect($(".govuk-back-link").attr("href")).toBe("/reference-data");
    assertNoErrors($);
  });

  it("should render the search error", () => {
    const errors = [{ text: en.locationNotFound, href: "#location-search" }];
    const { $ } = render(env, TEMPLATE, { t: en, errors });

    assertErrorSummary($, [en.locationNotFound]);
    expect($("#location-search-error").text()).toContain(en.locationNotFound);
  });

  it("should render Welsh content and have matching keys", () => {
    const { $ } = render(env, TEMPLATE, { t: cy, locale: "cy" });

    expect($("h1").text().trim()).toBe(cy.heading);
    expect($("input#location-search").attr("data-locale")).toBe("cy");
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
  });
});

describe("court-not-found template", () => {
  const TEMPLATE = "(system-admin)/update-court-search/court-not-found.njk";

  it("should render the heading and a link back to the search", () => {
    const { $ } = render(env, TEMPLATE, { t: courtMaintenanceEn });

    expect($("h1").text().trim()).toBe("Court not found");
    expect($("a[href='/update-court-search']").text().trim()).toBe(courtMaintenanceEn.courtNotFound.linkText);
  });

  it("should render Welsh content", () => {
    const { $ } = render(env, TEMPLATE, { t: courtMaintenanceCy });

    expect($("h1").text().trim()).toBe(courtMaintenanceCy.courtNotFound.heading);
  });
});
