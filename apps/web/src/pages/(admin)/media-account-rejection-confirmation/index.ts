import { getApplicationById } from "@hmcts/admin-pages";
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

    // Get rejection reasons from session
    const sessionReasons = req.session?.rejectionReasons || {};
    const selectedReasons = sessionReasons.selectedReasons || [];
    const reasonsList = selectedReasons.map((key: string) => en.reasons[key as keyof typeof en.reasons]);

    res.render("media-account-rejection-confirmation/index", {
      pageTitle: en.pageTitle,
      tableHeaders: en.tableHeaders,
      reasonsHeading: en.reasonsHeading,
      viewLinkText: en.viewLinkText,
      whatHappensNextHeading: en.whatHappensNextHeading,
      whatHappensNextText: en.whatHappensNextText,
      returnLink: en.returnLink,
      application,
      reasonsList
    });
  } catch (error) {
    console.error("Failed to load media application for rejection confirmation:", error instanceof Error ? error.message : "unknown error");
    res.render("media-account-rejection-confirmation/index", {
      pageTitle: en.pageTitle,
      error: en.errorMessages.loadFailed,
      application: null
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), getHandler];
