import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration/index.njk";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function renderPage(locale: typeof en | typeof cy = en, lngParam = "") {
  return render(env, TEMPLATE, { ...locale, lngParam, tiles: locale.tiles.map((tile) => ({ ...tile, href: `${tile.href}${lngParam}` })) });
}

describe("migration template", () => {
  it("should render the heading and a tile for each migration tool", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.title);
    expect($("a.admin-tile")).toHaveLength(4);
    expect($('a.admin-tile[href="/migration-connection-check"] .admin-tile__heading').text()).toBe(en.tiles[0].title);
    expect($('a.admin-tile[href="/migration-connection-check"] .admin-tile__description').text()).toBe(en.tiles[0].description);
    expect($('a.admin-tile[href="/migration-locations"] .admin-tile__heading').text()).toBe("Locations");
    expect($('a.admin-tile[href="/migration-locations"] .admin-tile__description').text()).toBe(en.tiles[1].description);
    expect($('a.admin-tile[href="/migration-users"] .admin-tile__heading').text()).toBe("Users (including subscriptions)");
    expect($('a.admin-tile[href="/migration-users"] .admin-tile__description').text()).toBe(en.tiles[2].description);
    expect($('a.admin-tile[href="/test-data-cleanup"] .admin-tile__heading').text()).toBe(en.tiles[3].title);
    expect($('a.admin-tile[href="/test-data-cleanup"] .admin-tile__description').text()).toBe(en.tiles[3].description);
  });

  it("should render only the tiles it is given", () => {
    const { $ } = render(env, TEMPLATE, { ...en, lngParam: "", tiles: [en.tiles[0]] });

    expect($("a.admin-tile")).toHaveLength(1);
    expect($('a.admin-tile[href="/test-data-cleanup"]')).toHaveLength(0);
  });

  it("should render a back link to the dashboard", () => {
    const { $ } = renderPage();

    expect($('a.govuk-back-link[href="/system-admin-dashboard"]').text()).toBe(en.back);
  });

  it("should render Welsh content and keep the language on links", () => {
    const { $ } = renderPage(cy, "?lng=cy");

    expect($("h1").text()).toContain(cy.title);
    expect($('a.admin-tile[href="/migration-connection-check?lng=cy"]')).toHaveLength(1);
    expect($('a.admin-tile[href="/migration-locations?lng=cy"] .admin-tile__heading').text()).toBe(cy.tiles[1].title);
    expect($('a.admin-tile[href="/migration-users?lng=cy"] .admin-tile__heading').text()).toBe(cy.tiles[2].title);
    expect($('a.admin-tile[href="/test-data-cleanup?lng=cy"] .admin-tile__heading').text()).toBe(cy.tiles[3].title);
    expect($('a.govuk-back-link[href="/system-admin-dashboard?lng=cy"]').text()).toBe(cy.back);
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    expect(en.tiles).toHaveLength(cy.tiles.length);
    for (const [index, tile] of en.tiles.entries()) {
      expect(Object.keys(tile).sort()).toEqual(Object.keys(cy.tiles[index]).sort());
      expect(cy.tiles[index].href).toBe(tile.href);
    }
  });
});
