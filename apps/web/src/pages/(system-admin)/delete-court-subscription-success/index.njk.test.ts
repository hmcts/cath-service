import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE = "(system-admin)/delete-court-subscription-success/index.njk";

function baseData(locationName: string) {
  return { ...en, locationName };
}

describe("delete-court-subscription-success template", () => {
  let env: nunjucks.Environment;

  beforeEach(() => {
    env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
  });

  it("should exist", () => {
    expect(existsSync(path.join(__dirname, "index.njk"))).toBe(true);
  });

  it("should render the success panel with the banner text", () => {
    const { $ } = render(env, TEMPLATE, baseData("Test Court"));

    expect($(".govuk-panel")).toHaveLength(1);
    expect($(".govuk-panel__title").text().trim()).toBe(en.pageTitle);
    expect($(".govuk-panel__body").text().trim()).toBe(en.bannerText);
    expect($("h2.govuk-heading-m").text()).toBe(en.nextStepsTitle);
  });

  it("should render the continue-deletion link with the court name to the confirm page", () => {
    const { $ } = render(env, TEMPLATE, baseData("Test Court"));

    const continueLink = $('a[href="/delete-court-reference-data-confirmation"]');
    expect(continueLink).toHaveLength(1);
    expect(continueLink.text().trim()).toBe(`${en.continueDeleteCourtLink} Test Court`);
  });

  it("should render the upload and home links", () => {
    const { $ } = render(env, TEMPLATE, baseData("Test Court"));

    expect($('a[href="/reference-data-upload"]').text()).toBe(en.uploadReferenceDataLink);
    expect($('a[href="/system-admin-dashboard"]').text()).toBe(en.homeLink);
    expect($(".govuk-list a")).toHaveLength(3);
  });
});
