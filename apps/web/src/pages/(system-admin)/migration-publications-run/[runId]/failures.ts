import { requireRole, USER_ROLES } from "@hmcts/auth";
import { buildPublicationMigrationFailureCsv, publicationMigrationCy, publicationMigrationEn } from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";

// Headings and reasons follow the admin's language. A reason narrows the CSV to that reason's failures, keeping the
// same columns; a reason with no failures in the run, or a repeated parameter, is not found
const getHandler = async (req: Request, res: Response) => {
  const runId = getParam(req.params, "runId") ?? "";
  const reason = req.query.reason || undefined;
  const csv =
    reason === undefined || typeof reason === "string"
      ? await buildPublicationMigrationFailureCsv(runId, res.locals.locale === "cy" ? publicationMigrationCy : publicationMigrationEn, reason)
      : undefined;

  if (csv === undefined) {
    return res.status(404).render("errors/404");
  }

  const suffix = typeof reason === "string" ? `-${reason.toLowerCase()}` : "";
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="migration-publications-${runId}${suffix}.csv"`);
  res.send(csv);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
