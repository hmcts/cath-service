import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/user-communication-success/index.njk";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("user-communication-success template", () => {
  it("should have matching English and Welsh locale keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
  });

  it("should render the panel title, cache note and next-step links", () => {
    const { $ } = render(env, TEMPLATE, { ...en, t: en, title: en.titleCreated });

    expect($(".govuk-panel__title").text().trim()).toBe(en.titleCreated);
    expect($("main").text()).toContain(en.cacheNote);
    expect($(".govuk-back-link")).toHaveLength(0);
    const links = $("main ul.govuk-list a");
    expect(links.eq(0).attr("href")).toBe("/user-communication-management");
    expect(links.eq(0).text().trim()).toBe(en.manageLink);
    expect(links.eq(1).attr("href")).toBe("/system-admin-dashboard");
    expect(links.eq(1).text().trim()).toBe(en.dashboardLink);
  });

  it("should render Welsh content when the cy locale is used", () => {
    const { $ } = render(env, TEMPLATE, { ...cy, t: cy, title: cy.titleDeleted });

    expect($(".govuk-panel__title").text().trim()).toBe(cy.titleDeleted);
    expect($("main h2").text().trim()).toBe(cy.nextStepsTitle);
  });
});
