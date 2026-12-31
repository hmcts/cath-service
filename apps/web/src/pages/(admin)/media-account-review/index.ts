import { APPLICATION_STATUS, getApplicationById } from "@hmcts/admin-pages";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.applicantId === "string" ? req.query.applicantId : undefined;

  if (!id) {
    return res.status(400).render("errors/400");
  }

  try {
    const application = await getApplicationById(id);

    if (!application) {
      return res.status(404).render("errors/404", {
        error: en.errorMessages.notFound
      });
    }

    if (application.status !== APPLICATION_STATUS.PENDING) {
      return res.render("media-account-review/index", {
        pageTitle: en.pageTitle,
        error: en.errorMessages.alreadyReviewed,
        application: null
      });
    }

    res.render("media-account-review/index", {
      pageTitle: en.pageTitle,
      tableHeaders: en.tableHeaders,
      proofOfIdText: en.proofOfIdText,
      viewProofOfId: en.viewProofOfId,
      viewProofOfIdHidden: en.viewProofOfIdHidden,
      approveButton: en.approveButton,
      rejectButton: en.rejectButton,
      fileNotAvailable: en.fileNotAvailable,
      application,
      proofOfIdFilename: application.proofOfIdOriginalName
    });
  } catch (error) {
    console.error("Failed to load media application for review:", error instanceof Error ? error.message : "unknown error");
    res.render("media-account-review/index", {
      pageTitle: en.pageTitle,
      error: en.errorMessages.loadFailed,
      application: null
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), getHandler];
