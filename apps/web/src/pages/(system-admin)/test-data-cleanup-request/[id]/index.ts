import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  buildCountComparisonRows,
  buildCriteriaRows,
  buildStatusTag,
  CLEANUP_STATUS,
  formatDateTime,
  getTestDataCleanupRequestWithLiveCounts,
  renderTestDataCleanupNotFound,
  requireTestDataCleanupEnabled,
  type TestDataCleanupRefusal,
  type TestDataCleanupSession,
  testDataCleanupCy,
  testDataCleanupEn
} from "@hmcts/system-admin-pages";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

// Each refusal links to the part of the page that explains it. #actions only exists while the request is pending,
// which holds for self-approval; the others mean the status or the counts changed.
const REFUSAL_ANCHORS: Record<TestDataCleanupRefusal, string> = {
  "self-approval": "#actions",
  "not-pending": "#status",
  "counts-increased": "#counts",
  "completion-not-recorded": "#status"
};

const getHandler = async (req: Request, res: Response) => {
  const result = await getTestDataCleanupRequestWithLiveCounts(getParam(req.params, "id") ?? "");
  if (!result) {
    return renderTestDataCleanupNotFound(res);
  }

  const locale = res.locals.locale === "cy" ? "cy" : "en";
  const t = locale === "cy" ? cy : en;
  const shared = locale === "cy" ? testDataCleanupCy : testDataCleanupEn;
  const { request, liveCounts } = result;

  const session = req.session as TestDataCleanupSession;
  const refusals = session.testDataCleanupErrors ?? [];
  delete session.testDataCleanupErrors;

  const isCompleted = request.status === CLEANUP_STATUS.COMPLETED || request.status === CLEANUP_STATUS.COMPLETED_WITH_ERRORS;
  const columns = [
    { heading: t.countColumns.preview, counts: request.previewCounts },
    { heading: t.countColumns.live, counts: liveCounts },
    { heading: t.countColumns.deleted, counts: request.deletedCounts }
  ].filter((column) => column.counts !== null);

  res.render("test-data-cleanup-request/[id]/index", {
    ...t,
    en,
    cy,
    back: shared.back,
    errorSummaryTitle: shared.errorSummaryTitle,
    lngParam: locale === "cy" ? "?lng=cy" : "",
    requestId: request.id,
    isPending: request.status === CLEANUP_STATUS.PENDING_APPROVAL,
    isCompleted,
    isOwnRequest: request.requestedById === req.user?.id,
    statusTag: buildStatusTag(request.status, shared),
    detailRows: [
      { key: { text: t.details.requestedBy }, value: { text: request.requestedByEmail } },
      { key: { text: t.details.requestedAt }, value: { text: formatDateTime(request.requestedAt.toISOString()) } },
      ...(request.decidedByEmail ? [{ key: { text: t.details.decidedBy }, value: { text: request.decidedByEmail } }] : []),
      ...(request.decidedAt ? [{ key: { text: t.details.decidedAt }, value: { text: formatDateTime(request.decidedAt.toISOString()) } }] : [])
    ],
    criteriaRows: buildCriteriaRows(request.criteria, shared, locale),
    countHead: [{ text: t.countColumns.dataType }, ...columns.map((column) => ({ text: column.heading, format: "numeric" }))],
    countRows: buildCountComparisonRows(
      columns.map((column) => column.counts),
      shared
    ),
    errors: refusals.length > 0 ? refusals.map((refusal) => ({ text: t.errorMessages[refusal], href: REFUSAL_ANCHORS[refusal] })) : undefined
  });
};

export const GET: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
