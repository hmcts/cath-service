import { APPLICATION_STATUS, getApplicationById } from "@hmcts/admin-pages";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getParam } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const id = getParam(req.params, "id");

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
      return res.render("media-applications/[id]/index", {
        pageTitle: en.pageTitle,
        error: en.errorMessages.alreadyReviewed,
        application: null
      });
    }

    res.render("media-applications/[id]/index", {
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
  } catch (_error) {
    res.render("media-applications/[id]/index", {
      pageTitle: en.pageTitle,
      error: en.errorMessages.loadFailed,
      application: null
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), getHandler];
