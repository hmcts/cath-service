import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  buildCountRows,
  buildCriteriaRows,
  getTestDataCleanupRequest,
  renderTestDataCleanupNotFound,
  requireTestDataCleanupEnabled,
  testDataCleanupEn
} from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.id === "string" ? req.query.id : "";
  const request = await getTestDataCleanupRequest(id);
  if (!request) {
    return renderTestDataCleanupNotFound(res);
  }

  res.render("test-data-cleanup-requested/index", {
    ...en,
    back: testDataCleanupEn.back,
    criteriaRows: buildCriteriaRows(request.criteria, testDataCleanupEn),
    countRows: buildCountRows(request.previewCounts, testDataCleanupEn)
  });
};

export const GET: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
