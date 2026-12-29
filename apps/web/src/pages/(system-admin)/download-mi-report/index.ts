import { requireRole, USER_ROLES } from "@hmcts/auth";
import { AuditLogAction, buildMiReport, validateMiReportSelection } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const getHandler = async (_req: Request, res: Response) => {
  res.render("download-mi-report/index", buildViewModel());
};

const postHandler = async (req: Request, res: Response) => {
  const result = validateMiReportSelection(req.body, { periodError: en.periodError, reportTypeError: en.reportTypeError });

  if (!result.isValid) {
    return res.render("download-mi-report/index", {
      ...buildViewModel(req.body),
      errors: result.errors,
      periodError: result.errors.some((error) => error.href === "#period") ? { text: en.periodError } : undefined,
      reportTypeError: result.errors.some((error) => error.href === "#reportType") ? { text: en.reportTypeError } : undefined
    });
  }

  const { buffer, filename } = await buildMiReport(result.reportType, result.period);

  req.auditMetadata = {
    action: AuditLogAction.DOWNLOAD_MI_REPORT,
    entityInfo: `Report: ${result.reportType}, Period: ${result.period}`
  };

  res.setHeader("Content-Type", XLSX_CONTENT_TYPE);
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(buffer);
};

function buildViewModel(data?: Record<string, unknown>) {
  return {
    ...en,
    periodItems: en.periodOptions.map((option) => ({
      value: option.value,
      text: option.text,
      selected: data?.period === option.value
    })),
    reportTypeItems: en.reportTypeOptions.map((option) => ({
      value: option.value,
      text: option.text,
      selected: data?.reportType === option.value
    })),
    periodError: undefined,
    reportTypeError: undefined,
    errors: undefined
  };
}

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
