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
  testDataCleanupEn
} from "@hmcts/system-admin-pages";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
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

  const { request, liveCounts } = result;

  const session = req.session as TestDataCleanupSession;
  const refusals = session.testDataCleanupErrors ?? [];
  delete session.testDataCleanupErrors;

  const isCompleted = request.status === CLEANUP_STATUS.COMPLETED || request.status === CLEANUP_STATUS.COMPLETED_WITH_ERRORS;
  const columns = [
    { heading: en.countColumns.preview, counts: request.previewCounts },
    { heading: en.countColumns.live, counts: liveCounts },
    { heading: en.countColumns.deleted, counts: request.deletedCounts }
  ].filter((column) => column.counts !== null);

  res.render("test-data-cleanup-request/[id]/index", {
    ...en,
    back: testDataCleanupEn.back,
    errorSummaryTitle: testDataCleanupEn.errorSummaryTitle,
    requestId: request.id,
    isPending: request.status === CLEANUP_STATUS.PENDING_APPROVAL,
    isCompleted,
    isOwnRequest: request.requestedById === req.user?.id,
    statusTag: buildStatusTag(request.status, testDataCleanupEn),
    detailRows: [
      { key: { text: en.details.requestedBy }, value: { text: request.requestedByEmail } },
      { key: { text: en.details.requestedAt }, value: { text: formatDateTime(request.requestedAt.toISOString()) } },
      ...(request.decidedByEmail ? [{ key: { text: en.details.decidedBy }, value: { text: request.decidedByEmail } }] : []),
      ...(request.decidedAt ? [{ key: { text: en.details.decidedAt }, value: { text: formatDateTime(request.decidedAt.toISOString()) } }] : [])
    ],
    criteriaRows: buildCriteriaRows(request.criteria, testDataCleanupEn),
    countHead: [{ text: en.countColumns.dataType }, ...columns.map((column) => ({ text: column.heading, format: "numeric" }))],
    countRows: buildCountComparisonRows(
      columns.map((column) => column.counts),
      testDataCleanupEn
    ),
    errors: refusals.length > 0 ? refusals.map((refusal) => ({ text: en.errorMessages[refusal], href: REFUSAL_ANCHORS[refusal] })) : undefined
  });
};

export const GET: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
