import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  type CleanupActor,
  rejectTestDataCleanupRequest,
  renderTestDataCleanupNotFound,
  requireTestDataCleanupEnabled,
  type TestDataCleanupSession
} from "@hmcts/system-admin-pages";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";

const postHandler = async (req: Request, res: Response) => {
  const id = getParam(req.params, "id") ?? "";
  const lngParam = res.locals.locale === "cy" ? "?lng=cy" : "";
  const session = req.session as TestDataCleanupSession;
  const result = await rejectTestDataCleanupRequest(id, req.user as CleanupActor);

  if (result.kind === "not-found") {
    return renderTestDataCleanupNotFound(res);
  }

  if (result.kind === "not-pending") {
    session.testDataCleanupErrors = ["not-pending"];
    return res.redirect(`/test-data-cleanup-request/${id}${lngParam}`);
  }

  // rejectTestDataCleanupRequest writes its own audit entry
  req.auditMetadata = { shouldLog: false };
  session.testDataCleanupNotice = result.isWithdrawal ? "withdrawn" : "rejected";
  res.redirect(`/test-data-cleanup-requests${lngParam}`);
};

export const POST: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
