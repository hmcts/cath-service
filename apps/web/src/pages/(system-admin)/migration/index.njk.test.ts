import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration/index.njk";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function renderPage() {
  return render(env, TEMPLATE, en);
}

describe("migration template", () => {
  it("should render the heading and tiles linking to the connection check, locations and users", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.title);
    expect($("a.admin-tile")).toHaveLength(3);
    expect($('a.admin-tile[href="/migration-connection-check"] .admin-tile__heading').text()).toBe(en.tiles[0].title);
    expect($('a.admin-tile[href="/migration-connection-check"] .admin-tile__description').text()).toBe(en.tiles[0].description);
    expect($('a.admin-tile[href="/migration-locations"] .admin-tile__heading').text()).toBe("Locations");
    expect($('a.admin-tile[href="/migration-locations"] .admin-tile__description').text()).toBe(en.tiles[1].description);
    expect($('a.admin-tile[href="/migration-users"] .admin-tile__heading').text()).toBe("Users (including subscriptions)");
    expect($('a.admin-tile[href="/migration-users"] .admin-tile__description').text()).toBe(en.tiles[2].description);
  });

  it("should render a back link to the dashboard", () => {
    const { $ } = renderPage();

    expect($('a.govuk-back-link[href="/system-admin-dashboard"]').text()).toBe(en.back);
  });
});
