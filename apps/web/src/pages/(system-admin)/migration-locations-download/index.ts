import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getRunExcel, isRunId } from "@hmcts/location-migration";
import { errorViewsCy, errorViewsEn } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";

const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const FILENAME_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

const getHandler = async (req: Request, res: Response) => {
  const runId = req.query.runId;
  const run = isRunId(runId) ? await getRunExcel(runId) : null;
  if (!run) {
    return res.status(404).render("errors/404", {
      en: errorViewsEn.error404,
      cy: errorViewsCy.error404,
      t: res.locals.locale === "cy" ? errorViewsCy.error404 : errorViewsEn.error404
    });
  }

  res.setHeader("Content-Type", XLSX_CONTENT_TYPE);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="location-migration-${formatFilenameDate(run.startedAt)}-${run.isDryRun ? "dry-run" : "migration"}.xlsx"`
  );
  res.setHeader("Cache-Control", "no-store");
  res.send(run.excelFile);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];

function formatFilenameDate(date: Date): string {
  const part = Object.fromEntries(FILENAME_DATE_FORMAT.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${part.year}-${part.month}-${part.day}-${part.hour}${part.minute}`;
}
