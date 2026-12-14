import { requireRole, USER_ROLES } from "@hmcts/auth";
import {
  buildCountRows,
  CLEANUP_STATUS,
  getTestDataCleanupRequest,
  renderTestDataCleanupNotFound,
  requireTestDataCleanupEnabled,
  testDataCleanupEn
} from "@hmcts/system-admin-pages";
import { emptyCounts } from "@hmcts/test-data-cleanup";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const request = await getTestDataCleanupRequest(getParam(req.params, "id") ?? "");
  if (!request) {
    return renderTestDataCleanupNotFound(res);
  }

  // Until the run has finished there is nothing to show, so the request page is the right place
  if (request.status !== CLEANUP_STATUS.COMPLETED && request.status !== CLEANUP_STATUS.COMPLETED_WITH_ERRORS) {
    return res.redirect(`/test-data-cleanup-request/${request.id}`);
  }

  const blobFiles = request.blobFiles ?? { artefact: 0, publications: 0 };
  const hasErrors = request.status === CLEANUP_STATUS.COMPLETED_WITH_ERRORS;

  res.render("test-data-cleanup-complete/[id]/index", {
    ...en,
    // The layout builds the <title> from pageTitle, so it must name the same outcome as the h1
    pageTitle: hasErrors ? en.pageTitleWithErrors : en.pageTitle,
    back: testDataCleanupEn.back,
    requestId: request.id,
    hasErrors,
    panelText: en.panelBody(request.deletedTotal ?? 0),
    deletedRows: buildCountRows(request.deletedCounts ?? emptyCounts(), testDataCleanupEn),
    fileRows: [
      { key: { text: en.files.artefact }, value: { text: blobFiles.artefact.toString() } },
      { key: { text: en.files.publications }, value: { text: blobFiles.publications.toString() } }
    ],
    problems: [
      ...request.failures.map((failure) => `${testDataCleanupEn.dataTypes[failure.step]}: ${failure.error}`),
      ...request.blobFailures.map((failure) => `${en.filesFailed} ${failure.artefactId}: ${failure.error}`),
      ...request.skippedSteps.map((step) => `${testDataCleanupEn.dataTypes[step]}: ${en.skippedStep}`)
    ]
  });
};

export const GET: RequestHandler[] = [requireTestDataCleanupEnabled(), requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
