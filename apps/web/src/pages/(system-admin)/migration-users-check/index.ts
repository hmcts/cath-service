import { requireRole, USER_ROLES } from "@hmcts/auth";
import { describeRunStartForAudit, isUserSourceConfigured, RUN_MODE, startUserMigration, toRunActor } from "@hmcts/migration";
import { AuditLogAction } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";

const CHECK_OPTIONS = { scope: "ALL" } as const;

// A form of its own, so options validation never blocks it. The result feeds the summary panel, not the history.
const postHandler = async (req: Request, res: Response) => {
  const lngParam = res.locals.locale === "cy" ? "?lng=cy" : "";
  req.auditMetadata = { shouldLog: false };

  if (isUserSourceConfigured()) {
    const result = await startUserMigration({ mode: RUN_MODE.CHECK, options: CHECK_OPTIONS, actor: toRunActor(req.user!) });
    if (result.kind === "acquired") {
      req.auditMetadata = {
        shouldLog: true,
        action: AuditLogAction.CHECK_USERS_MIGRATION,
        entityInfo: describeRunStartForAudit(result.runId, RUN_MODE.CHECK, CHECK_OPTIONS)
      };
    }
  }

  res.redirect(`/migration-users${lngParam}`);
};

export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
