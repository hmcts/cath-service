import { requireRole, USER_ROLES } from "@hmcts/auth";
import { buildPublicationMigrationNoteCsv, publicationMigrationCy, publicationMigrationEn } from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";

// The publications not migrated, or the changes made, as the failures CSV is for failures. The kind is required; a
// reason narrows the CSV to that reason's notes. An unknown kind, a reason with no notes, or a repeated parameter is
// not found
const getHandler = async (req: Request, res: Response) => {
  const runId = getParam(req.params, "runId") ?? "";
  const { kind } = req.query;
  const reason = req.query.reason || undefined;
  const csv =
    typeof kind === "string" && (reason === undefined || typeof reason === "string")
      ? await buildPublicationMigrationNoteCsv(runId, kind, res.locals.locale === "cy" ? publicationMigrationCy : publicationMigrationEn, reason)
      : undefined;

  if (csv === undefined) {
    return res.status(404).render("errors/404");
  }

  const suffix = [kind as string, ...(typeof reason === "string" ? [reason] : [])].map((part) => `-${part.toLowerCase()}`).join("");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="migration-publications-${runId}${suffix}.csv"`);
  res.send(csv);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
