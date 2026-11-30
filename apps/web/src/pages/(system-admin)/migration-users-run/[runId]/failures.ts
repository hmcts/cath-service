import { requireRole, USER_ROLES } from "@hmcts/auth";
import { buildUserMigrationFailureCsv, migrationCy, migrationEn } from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";

// Headings and reasons follow the admin's language
const getHandler = async (req: Request, res: Response) => {
  const runId = getParam(req.params, "runId") ?? "";
  const csv = await buildUserMigrationFailureCsv(runId, res.locals.locale === "cy" ? migrationCy : migrationEn);

  if (csv === undefined) {
    return res.status(404).render("errors/404");
  }

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="migration-users-${runId}.csv"`);
  res.send(csv);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
