import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  buildCountRows,
  buildCriteriaRows,
  type CleanupActor,
  raiseTestDataCleanupRequest,
  requireTestDataCleanupEnabled,
  type TestDataCleanupSession,
  testDataCleanupEn
} from "@hmcts/system-admin-pages";
import { type CleanupCounts, type CleanupCriteria, countCleanupMatches, totalCount } from "@hmcts/test-data-cleanup";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const criteria = (req.session as TestDataCleanupSession).testDataCleanup?.criteria;
  if (!criteria) {
    return redirectToSearch(res);
  }

  const counts = await countCleanupMatches(criteria);
  if (totalCount(counts) === 0) {
    return redirectToSearch(res);
  }

  renderPage(res, criteria, counts, "");
};

const postHandler = async (req: Request, res: Response) => {
  const session = req.session as TestDataCleanupSession;
  const criteria = session.testDataCleanup?.criteria;
  if (!criteria) {
    return redirectToSearch(res);
  }

  const confirmPrefix = typeof req.body?.confirmPrefix === "string" ? req.body.confirmPrefix.trim() : "";
  // Counts are taken again here so the request stores what matched when the admin confirmed, not when they searched
  const counts = await countCleanupMatches(criteria);

  if (confirmPrefix !== criteria.prefix) {
    const message = confirmPrefix === "" ? en.errorMessages.required : en.errorMessages.mismatch;
    return renderPage(res, criteria, counts, confirmPrefix, message);
  }

  if (totalCount(counts) === 0) {
    return redirectToSearch(res);
  }

  const request = await raiseTestDataCleanupRequest(criteria, counts, req.user as CleanupActor);
  // raiseTestDataCleanupRequest writes its own audit entry
  req.auditMetadata = { shouldLog: false };
  delete session.testDataCleanup;

  res.redirect(`/test-data-cleanup-requested?id=${request.id}`);
};

export const GET: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];

function renderPage(res: Response, criteria: CleanupCriteria, counts: CleanupCounts, confirmPrefix: string, errorMessage?: string) {
  res.render("test-data-cleanup-confirm/index", {
    ...en,
    back: testDataCleanupEn.back,
    errorSummaryTitle: testDataCleanupEn.errorSummaryTitle,
    criteriaRows: buildCriteriaRows(criteria, testDataCleanupEn),
    countRows: buildCountRows(counts, testDataCleanupEn),
    data: { confirmPrefix },
    errors: errorMessage ? [{ text: errorMessage, href: "#confirmPrefix" }] : undefined,
    confirmPrefixError: errorMessage ? { text: errorMessage } : undefined
  });
}

function redirectToSearch(res: Response) {
  res.redirect("/test-data-cleanup");
}
