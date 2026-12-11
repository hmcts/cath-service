import { requireRole, USER_ROLES } from "@hmcts/auth";
import { buildReverseUserMigrationWorkbook, migrationCy, migrationEn } from "@hmcts/migration";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";

const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Headings follow the admin's language. A run with no users recorded (one from before they were) is not found
const getHandler = async (req: Request, res: Response) => {
  const runId = getParam(req.params, "runId") ?? "";
  const workbook = await buildReverseUserMigrationWorkbook(runId, res.locals.locale === "cy" ? migrationCy : migrationEn);

  if (workbook === undefined) {
    return res.status(404).render("errors/404");
  }

  res.setHeader("Content-Type", XLSX_CONTENT_TYPE);
  res.setHeader("Content-Disposition", `attachment; filename="migration-reverse-users-${runId}.xlsx"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(workbook);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
