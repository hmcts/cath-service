import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  buildCountRows,
  buildCriteriaRows,
  getTestDataCleanupRequest,
  renderTestDataCleanupNotFound,
  requireTestDataCleanupEnabled,
  testDataCleanupCy,
  testDataCleanupEn
} from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.id === "string" ? req.query.id : "";
  const request = await getTestDataCleanupRequest(id);
  if (!request) {
    return renderTestDataCleanupNotFound(res);
  }

  const locale = res.locals.locale === "cy" ? "cy" : "en";
  const t = locale === "cy" ? cy : en;
  const shared = locale === "cy" ? testDataCleanupCy : testDataCleanupEn;

  res.render("test-data-cleanup-requested/index", {
    ...t,
    en,
    cy,
    back: shared.back,
    lngParam: locale === "cy" ? "?lng=cy" : "",
    criteriaRows: buildCriteriaRows(request.criteria, shared, locale),
    countRows: buildCountRows(request.previewCounts, shared)
  });
};

export const GET: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
