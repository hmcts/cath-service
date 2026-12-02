import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  approveAndRunTestDataCleanup,
  type CleanupActor,
  renderTestDataCleanupNotFound,
  requireTestDataCleanupEnabled,
  type TestDataCleanupSession
} from "@hmcts/system-admin-pages";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";

const postHandler = async (req: Request, res: Response) => {
  const id = getParam(req.params, "id") ?? "";
  const lngParam = res.locals.locale === "cy" ? "?lng=cy" : "";
  const result = await approveAndRunTestDataCleanup(id, req.user as CleanupActor);

  if (result.kind === "not-found") {
    return renderTestDataCleanupNotFound(res);
  }

  if (result.kind === "approved") {
    // approveAndRunTestDataCleanup writes the approval and run audit entries itself
    req.auditMetadata = { shouldLog: false };
    return res.redirect(`/test-data-cleanup-complete/${result.request.id}${lngParam}`);
  }

  if (result.kind === "completion-not-recorded") {
    // The clean-up ran and its run audit entry was written; only saving the result failed, so this is not a refused attempt
    req.auditMetadata = { shouldLog: false };
  }

  // A refused approval is shown on the request page; the session key lets the audit middleware record the attempt
  (req.session as TestDataCleanupSession).testDataCleanupErrors = [result.kind];
  res.redirect(`/test-data-cleanup-request/${id}${lngParam}`);
};

export const POST: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
