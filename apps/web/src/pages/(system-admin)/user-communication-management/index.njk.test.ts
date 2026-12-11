import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/user-communication-management/index.njk";
const COLUMN = { type: 0, targets: 1, message: 2, welshMessage: 3, lastUpdated: 4, actions: 5 };
const ID = "0b8f7e9c-1a2b-4c3d-8e9f-0a1b2c3d4e5f";

function buildRow(overrides = {}) {
  return {
    id: ID,
    number: 1,
    type: "Users viewing a specific court or tribunal",
    targets: ["Test Court", "99 (not found)"],
    message: "Court closed",
    welshMessage: "Llys ar gau",
    lastUpdated: "2 December 2026 at 10:30",
    ...overrides
  };
}

function renderList(rows: unknown[], locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, { ...locale, t: locale, back: "Back", rows });
}

function cells($: ReturnType<typeof renderList>["$"], rowIndex = 0) {
  return $("#user-communications tbody tr").eq(rowIndex).find("td");
}

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

describe("user-communication-management template", () => {
  it("should have matching English and Welsh locale keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
  });

  it("should render the heading and an add button linking to the details page", () => {
    const { $ } = renderList([]);

    expect($("h1").text().trim()).toBe(en.title);
    const addButton = $("a.govuk-button");
    expect(addButton.text().trim()).toBe(en.addButton);
    expect(addButton.attr("href")).toBe("/user-communication-details");
  });

  it("should link back to the system admin dashboard", () => {
    const { $ } = renderList([]);

    expect($(".govuk-back-link").attr("href")).toBe("/system-admin-dashboard");
  });

  it("should render the empty state and no table when there are no communications", () => {
    const { $ } = renderList([]);

    expect($("table")).toHaveLength(0);
    expect($("main").text()).toContain(en.emptyState);
  });

  it("should render a column header for every field", () => {
    const { $ } = renderList([buildRow()]);

    const headers = $("#user-communications thead th")
      .map((_, el) => $(el).text().trim())
      .get();
    expect(headers).toEqual([en.typeColumn, en.targetsColumn, en.messageColumn, en.welshMessageColumn, en.lastUpdatedColumn, en.actionsColumn]);
    expect($("#user-communications caption").hasClass("govuk-visually-hidden")).toBe(true);
  });

  it("should render one row per communication with its values", () => {
    const { $ } = renderList([buildRow(), buildRow({ id: "second", number: 2 })]);

    expect($("#user-communications tbody tr")).toHaveLength(2);
    const row = cells($);
    expect(row.eq(COLUMN.type).text().trim()).toBe("Users viewing a specific court or tribunal");
    expect(row.eq(COLUMN.message).text().trim()).toBe("Court closed");
    expect(row.eq(COLUMN.welshMessage).text().trim()).toBe("Llys ar gau");
    expect(row.eq(COLUMN.lastUpdated).text().trim()).toBe("2 December 2026 at 10:30");
  });

  it("should list each target, including unresolved ones", () => {
    const { $ } = renderList([buildRow()]);

    const targets = cells($)
      .eq(COLUMN.targets)
      .find("li")
      .map((_, el) => $(el).text().trim())
      .get();
    expect(targets).toEqual(["Test Court", "99 (not found)"]);
  });

  it("should show everyone as the target and none for a missing Welsh message", () => {
    const { $ } = renderList([buildRow({ targets: [], welshMessage: null })]);

    expect(cells($).eq(COLUMN.targets).text().trim()).toBe(en.allUsersTarget);
    expect(cells($).eq(COLUMN.welshMessage).text().trim()).toBe(en.noWelshMessage);
  });

  it("should render change and delete links with visually hidden row context", () => {
    const { $ } = renderList([buildRow({ number: 2 })]);

    const links = cells($).eq(COLUMN.actions).find("a");
    expect(links).toHaveLength(2);
    expect(links.eq(0).attr("href")).toBe(`/user-communication-details?id=${ID}`);
    expect(links.eq(0).text().trim()).toBe(`${en.changeLink} ${en.rowContext} 2`);
    expect(links.eq(0).find(".govuk-visually-hidden").text().trim()).toBe(`${en.rowContext} 2`);
    expect(links.eq(1).attr("href")).toBe(`/user-communication-delete?id=${ID}`);
    expect(links.eq(1).text().trim()).toBe(`${en.deleteLink} ${en.rowContext} 2`);
  });

  it("should escape HTML in messages and targets", () => {
    const { $ } = renderList([buildRow({ message: "<script>alert(1)</script>", targets: ["<b>Court</b>"] })]);

    expect($("script:contains('alert(1)')")).toHaveLength(0);
    expect(cells($).eq(COLUMN.message).text().trim()).toBe("<script>alert(1)</script>");
    expect(cells($).eq(COLUMN.targets).find("b")).toHaveLength(0);
    expect(cells($).eq(COLUMN.targets).text().trim()).toBe("<b>Court</b>");
  });

  it("should render Welsh content when the cy locale is used", () => {
    const { $ } = renderList([buildRow()], cy);

    expect($("h1").text().trim()).toBe(cy.title);
    expect($("#user-communications thead th").eq(COLUMN.actions).text().trim()).toBe(cy.actionsColumn);
    expect(cells($).eq(COLUMN.actions).find("a").eq(0).text()).toContain(cy.changeLink);
  });
});
