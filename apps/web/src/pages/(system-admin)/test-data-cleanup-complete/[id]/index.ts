import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  buildCountRows,
  CLEANUP_STATUS,
  getTestDataCleanupRequest,
  renderTestDataCleanupNotFound,
  requireTestDataCleanupEnabled,
  testDataCleanupCy,
  testDataCleanupEn
} from "@hmcts/system-admin-pages";
import { emptyCounts } from "@hmcts/test-data-cleanup";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy } from "./cy.js";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const request = await getTestDataCleanupRequest(getParam(req.params, "id") ?? "");
  if (!request) {
    return renderTestDataCleanupNotFound(res);
  }

  const locale = res.locals.locale === "cy" ? "cy" : "en";
  const t = locale === "cy" ? cy : en;
  const shared = locale === "cy" ? testDataCleanupCy : testDataCleanupEn;
  const lngParam = locale === "cy" ? "?lng=cy" : "";

  // Until the run has finished there is nothing to show, so the request page is the right place
  if (request.status !== CLEANUP_STATUS.COMPLETED && request.status !== CLEANUP_STATUS.COMPLETED_WITH_ERRORS) {
    return res.redirect(`/test-data-cleanup-request/${request.id}${lngParam}`);
  }

  const blobFiles = request.blobFiles ?? { artefact: 0, publications: 0 };
  const hasErrors = request.status === CLEANUP_STATUS.COMPLETED_WITH_ERRORS;

  res.render("test-data-cleanup-complete/[id]/index", {
    ...t,
    // The layout builds the <title> from pageTitle, so it must name the same outcome as the h1
    pageTitle: hasErrors ? t.pageTitleWithErrors : t.pageTitle,
    en,
    cy,
    back: shared.back,
    lngParam,
    requestId: request.id,
    hasErrors,
    panelText: t.panelBody(request.deletedTotal ?? 0),
    deletedRows: buildCountRows(request.deletedCounts ?? emptyCounts(), shared),
    fileRows: [
      { key: { text: t.files.artefact }, value: { text: blobFiles.artefact.toString() } },
      { key: { text: t.files.publications }, value: { text: blobFiles.publications.toString() } }
    ],
    problems: [
      ...request.failures.map((failure) => `${shared.dataTypes[failure.step]}: ${failure.error}`),
      ...request.blobFailures.map((failure) => `${t.filesFailed} ${failure.artefactId}: ${failure.error}`),
      ...request.skippedSteps.map((step) => `${shared.dataTypes[step]}: ${t.skippedStep}`)
    ]
  });
};

export const GET: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
