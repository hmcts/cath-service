import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTestEnvironment, render } from "@hmcts/test-support";
import type nunjucks from "nunjucks";
import { beforeEach, describe, expect, it } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = "(system-admin)/test-data-cleanup-request/[id]/index.njk";
const ID = "r-1";

let env: nunjucks.Environment;

beforeEach(() => {
  env = createTestEnvironment([path.join(__dirname, "../../../"), path.join(__dirname, "../../../../../../../libs/web-core/src/views")]);
});

function renderPage(overrides: Record<string, unknown> = {}, locale: typeof en | typeof cy = en) {
  return render(env, TEMPLATE, {
    ...locale,
    back: "Back",
    errorSummaryTitle: "There is a problem",
    lngParam: "",
    requestId: ID,
    isPending: true,
    isCompleted: false,
    isOwnRequest: false,
    statusTag: { text: "Pending approval", classes: "govuk-tag--yellow" },
    detailRows: [{ key: { text: "Requested by" }, value: { text: "requester@example.com" } }],
    criteriaRows: [{ key: { text: "Prefix" }, value: { text: "E2E_123_" } }],
    countHead: [{ text: "Data type" }, { text: "When requested", format: "numeric" }, { text: "Now", format: "numeric" }],
    countRows: [[{ text: "Users" }, { text: "2", format: "numeric" }, { text: "2", format: "numeric" }]],
    ...overrides
  });
}

describe("test-data-cleanup-request template", () => {
  it("should render the status as tag text, the details, the criteria and the count table", () => {
    const { $ } = renderPage();

    expect($("h1").text()).toContain(en.pageTitle);
    expect($("#status").text()).toContain("Pending approval");
    expect($("#status").hasClass("govuk-tag--yellow")).toBe(true);
    expect($("#details").text()).toContain("requester@example.com");
    expect($("#criteria").text()).toContain("E2E_123_");
    expect($("#counts caption").text()).toContain(en.countsCaption);
    expect($("#counts thead th")).toHaveLength(3);
    expect($("#counts tbody tr th").first().text()).toContain("Users");
  });

  it("should give another admin separate approve and reject forms", () => {
    const { $ } = renderPage();

    expect($(`form[action="/test-data-cleanup-request/${ID}/approve"] button#approve`).text()).toContain(en.approveButton);
    expect($(`form[action="/test-data-cleanup-request/${ID}/reject"] button#reject`).text()).toContain(en.rejectButton);
    expect($(".govuk-warning-text").text()).toContain(en.approveWarning);
    expect($("#own-request")).toHaveLength(0);
  });

  it("should not render the approve button for the requester, and offer withdrawal instead", () => {
    const { $ } = renderPage({ isOwnRequest: true });

    expect($(`form[action$="/approve"]`)).toHaveLength(0);
    expect($("#own-request").text()).toContain(en.ownRequestText);
    expect($(`form[action="/test-data-cleanup-request/${ID}/reject"] button`).text()).toContain(en.withdrawButton);
  });

  it("should show no actions for a decided request, and link to the completion page once complete", () => {
    const { $ } = renderPage({ isPending: false, isCompleted: true, statusTag: { text: "Completed", classes: "govuk-tag--green" } });

    expect($("form")).toHaveLength(0);
    expect($(`a[href="/test-data-cleanup-complete/${ID}"]`).text()).toContain(en.viewCompletionLink);
  });

  it("should not link to the completion page before the run", () => {
    expect(renderPage().$(`a[href="/test-data-cleanup-complete/${ID}"]`)).toHaveLength(0);
  });

  it("should show a refusal in the error summary linked to the actions", () => {
    const { $ } = renderPage({ errors: [{ text: en.errorMessages["self-approval"], href: "#actions" }] });

    expect($(".govuk-error-summary a[href='#actions']").text()).toContain(en.errorMessages["self-approval"]);
    expect($("#actions")).toHaveLength(1);
  });

  it("should link a decided request's refusals to elements that exist, with no empty actions block", () => {
    const { $ } = renderPage({
      isPending: false,
      statusTag: { text: "Running", classes: "govuk-tag--blue" },
      errors: [
        { text: en.errorMessages["not-pending"], href: "#status" },
        { text: en.errorMessages["completion-not-recorded"], href: "#status" },
        { text: en.errorMessages["counts-increased"], href: "#counts" }
      ]
    });

    expect($("#actions")).toHaveLength(0);
    $(".govuk-error-summary a").each((_index, link) => {
      expect($($(link).attr("href"))).toHaveLength(1);
    });
  });

  it("should render Welsh content and keep the language on form actions", () => {
    const { $ } = renderPage({ lngParam: "?lng=cy" }, cy);

    expect($("h1").text()).toContain(cy.pageTitle);
    expect($(`form[action="/test-data-cleanup-request/${ID}/approve?lng=cy"]`)).toHaveLength(1);
    expect($('a.govuk-back-link[href="/test-data-cleanup-requests?lng=cy"]')).toHaveLength(1);
  });
});
