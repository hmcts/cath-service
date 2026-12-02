import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  buildStatusTag,
  type CleanupRequestView,
  escapeHtml,
  formatDateTime,
  listPendingTestDataCleanupRequests,
  listTestDataCleanupHistory,
  requireTestDataCleanupEnabled,
  type TestDataCleanupSession,
  testDataCleanupCy,
  testDataCleanupEn
} from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

// Emails and prefixes have no spaces to wrap at. govuk-!-text-break-word is not enough inside a table:
// overflow-wrap: break-word does not narrow a column's minimum width, so only "anywhere" stops the overflow
const BREAK_WORD = "app-wrap-anywhere";

const getHandler = async (req: Request, res: Response) => {
  const locale = res.locals.locale === "cy" ? "cy" : "en";
  const t = locale === "cy" ? cy : en;
  const shared = locale === "cy" ? testDataCleanupCy : testDataCleanupEn;
  const lngParam = locale === "cy" ? "?lng=cy" : "";

  const session = req.session as TestDataCleanupSession;
  const notice = session.testDataCleanupNotice;
  delete session.testDataCleanupNotice;

  const [pending, history] = await Promise.all([listPendingTestDataCleanupRequests(), listTestDataCleanupHistory()]);
  const viewLink = (request: CleanupRequestView) =>
    `<a class="govuk-link" href="/test-data-cleanup-request/${request.id}${lngParam}">${escapeHtml(t.viewLink)}<span class="govuk-visually-hidden"> ${escapeHtml(t.viewLinkHidden)} ${escapeHtml(request.criteria.prefix)}</span></a>`;

  res.render("test-data-cleanup-requests/index", {
    ...t,
    en,
    cy,
    back: shared.back,
    lngParam,
    noticeText: notice ? t.notices[notice] : undefined,
    pendingRows: pending.map((request) => [
      { text: request.requestedByEmail, classes: BREAK_WORD },
      { text: formatDateTime(request.requestedAt.toISOString()) },
      { text: request.criteria.prefix, classes: BREAK_WORD },
      { text: request.previewTotal.toString(), format: "numeric" },
      { html: viewLink(request) }
    ]),
    historyRows: history.map((request) => {
      const tag = buildStatusTag(request.status, shared);
      return [
        { html: `<strong class="govuk-tag ${tag.classes}">${escapeHtml(tag.text)}</strong>` },
        { text: request.criteria.prefix, classes: BREAK_WORD },
        { text: request.requestedByEmail, classes: BREAK_WORD },
        { text: request.decidedByEmail ?? shared.noValue, classes: BREAK_WORD },
        { text: request.decidedAt ? formatDateTime(request.decidedAt.toISOString()) : shared.noValue },
        { text: request.deletedTotal === null ? shared.noValue : request.deletedTotal.toString(), format: "numeric" },
        { html: viewLink(request) }
      ];
    })
  });
};

export const GET: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
