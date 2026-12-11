import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(system-admin)/location-metadata-create-confirmed/index.njk";

describe("location-metadata-create-confirmed template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
  });

  it("should have matching English and Welsh content keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
  });

  it("should render the English panel, next steps and search link", () => {
    const { $ } = render(env, TEMPLATE, { ...en, pageTitle: en.pageTitleCreated, lng: "" });

    expect($(".govuk-panel__title").text().trim()).toBe(en.pageTitleCreated);
    expect($("p.govuk-body.govuk-\\!-font-weight-bold").text().trim()).toBe(en.nextStepsTitle);
    const searchLink = $('a[href="/location-metadata-search"]');
    expect(searchLink).toHaveLength(1);
    expect(searchLink.text().trim()).toBe(en.searchLocationMetadataLink);
  });

  it("should render the Welsh panel and a Welsh search link", () => {
    const { $ } = render(env, TEMPLATE, { ...cy, pageTitle: cy.pageTitleCreated, lng: "cy" });

    expect($(".govuk-panel__title").text().trim()).toBe(cy.pageTitleCreated);
    const searchLink = $('a[href="/location-metadata-search?lng=cy"]');
    expect(searchLink).toHaveLength(1);
    expect(searchLink.text().trim()).toBe(cy.searchLocationMetadataLink);
  });
});
