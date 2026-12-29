import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/migration-publications-og-test-upload/index.njk";
const COLUMN = { listType: 0, file: 1, outcome: 2, artefactId: 3, detail: 4 };

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en = en) {
  return render(env, TEMPLATE, {
    ...locale,
    introText: "Intro",
    summaryText: "1 of 2 uploaded",
    resultRows: [
      [
        { text: "CIVIL_DAILY_CAUSE_LIST" },
        { text: "civil-daily-cause-list/civilDailyCauseList.json" },
        { html: '<strong class="govuk-tag govuk-tag--green">Uploaded</strong>' },
        { text: "og-1" },
        { text: "" }
      ],
      [{ text: "ET_DAILY_LIST" }, { text: "et-daily-list/etDailyList.json" }, { html: "Rejected" }, { text: "" }, { text: "HTTP 400: <b>bad</b>" }]
    ],
    ...overrides
  });
}

describe("migration-publications-og-test-upload template", () => {
  it("should show the summary and a row per list type", () => {
    const { $ } = renderPage();

    expect($("h1").text().trim()).toBe(en.pageTitle);
    expect($("#og-test-upload-summary").text().trim()).toBe("1 of 2 uploaded");
    const rows = $("#og-test-upload-results tbody tr");
    expect(rows).toHaveLength(2);
    expect(rows.eq(0).children().eq(COLUMN.listType).text().trim()).toBe("CIVIL_DAILY_CAUSE_LIST");
    expect(rows.eq(0).find(".govuk-tag--green").text().trim()).toBe("Uploaded");
    expect(rows.eq(0).children().eq(COLUMN.artefactId).text().trim()).toBe("og-1");
    expect($('a.govuk-back-link[href="/migration-publications"]')).toHaveLength(1);
    expect($("#back-to-migration").attr("href")).toBe("/migration-publications");
  });

  it("should escape OG CaTH's rejection message", () => {
    const { $ } = renderPage();

    const detail = $("#og-test-upload-results tbody tr").eq(1).children().eq(COLUMN.detail);
    expect(detail.text().trim()).toBe("HTTP 400: <b>bad</b>");
    expect(detail.find("b")).toHaveLength(0);
  });
});
