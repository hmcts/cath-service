import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/test-data-cleanup-requests/index.njk";
const HISTORY_COLUMN = { status: 0, prefix: 1, requestedBy: 2, decidedBy: 3, decidedAt: 4, deleted: 5 };

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../"), path.join(__dirname, "../../../../../../libs/web-core/src/views")]);
});

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    back: "Back",
    lngParam: "",
    pendingRows: [
      [
        { text: "requester@example.com" },
        { text: "01/12/2026, 10:00" },
        { text: "E2E_123_" },
        { text: "3", format: "numeric" },
        { html: '<a class="govuk-link" href="/test-data-cleanup-request/r-1">View</a>' }
      ]
    ],
    historyRows: [
      [
        { html: '<strong class="govuk-tag govuk-tag--green">Completed</strong>' },
        { text: "E2E_456_" },
        { text: "requester@example.com" },
        { text: "approver@example.com" },
        { text: "01/12/2026, 11:00" },
        { text: "2", format: "numeric" },
        { html: '<a class="govuk-link" href="/test-data-cleanup-request/r-2">View</a>' }
      ]
    ],
    ...overrides
  });
}

describe("test-data-cleanup-requests template", () => {
  it("should render the waiting for approval table labelled by its heading", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.pageTitle);
    expect($("#pending-heading").text()).toContain(en.pendingHeading);
    expect($("#pending-requests").attr("aria-labelledby")).toBe("pending-heading");
    expect($("#pending-requests thead th")).toHaveLength(5);
    expect($('#pending-requests a[href="/test-data-cleanup-request/r-1"]')).toHaveLength(1);
    expect($("#pending-empty")).toHaveLength(0);
  });

  it("should render the history with the status as tag text", () => {
    const { $ } = renderPage();

    const cells = $("#history tbody tr").first().children();
    expect(cells.eq(HISTORY_COLUMN.status).find(".govuk-tag").text()).toBe("Completed");
    expect(cells.eq(HISTORY_COLUMN.requestedBy).text()).toContain("requester@example.com");
    expect(cells.eq(HISTORY_COLUMN.decidedBy).text()).toContain("approver@example.com");
    expect(cells.eq(HISTORY_COLUMN.deleted).text()).toContain("2");
  });

  it("should show empty messages instead of empty tables", () => {
    const { $ } = renderPage({ pendingRows: [], historyRows: [] });

    expect($("table")).toHaveLength(0);
    expect($("#pending-empty").text()).toContain(en.pendingEmpty);
    expect($("#history-empty").text()).toContain(en.historyEmpty);
  });

  it("should show a success banner only when there is a notice", () => {
    expect(renderPage().$(".govuk-notification-banner")).toHaveLength(0);

    const { $ } = renderPage({ noticeText: en.notices.rejected });
    expect($(".govuk-notification-banner--success").text()).toContain(en.notices.rejected);
  });

  it("should render Welsh content and keep the language on links", () => {
    const { $ } = renderPage({ lngParam: "?lng=cy" }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($('a.govuk-back-link[href="/migration?lng=cy"]')).toHaveLength(1);
    expect($('a[href="/test-data-cleanup?lng=cy"]').text()).toContain(cy.newSearchLink);
  });
});
