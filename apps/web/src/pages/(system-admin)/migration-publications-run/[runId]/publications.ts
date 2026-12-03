import { requireRole, USER_ROLES } from "@hmcts/auth";
import { buildPublicationRunWorkbook, publicationMigrationCy, publicationMigrationEn } from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";

const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// The publications the run migrated (would migrate, in a dry run), with a count per location
const getHandler = async (req: Request, res: Response) => {
  const runId = getParam(req.params, "runId") ?? "";
  const workbook = await buildPublicationRunWorkbook(runId, res.locals.locale === "cy" ? publicationMigrationCy : publicationMigrationEn);

  if (workbook === undefined) {
    return res.status(404).render("errors/404");
  }

  res.setHeader("Content-Type", XLSX_CONTENT_TYPE);
  res.setHeader("Content-Disposition", `attachment; filename="migration-publications-${runId}-publications.xlsx"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(workbook);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
