import { getApplicationById } from "@hmcts/admin-pages";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy as rejectedCy } from "./cy.js";
import { en as rejectedEn } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const lang = req.query.lng === "cy" ? rejectedCy : rejectedEn;
  const id = typeof req.query.applicantId === "string" ? req.query.applicantId : undefined;

  if (!id) {
    return res.status(400).render("errors/400");
  }

  try {
    const application = await getApplicationById(id);

    if (!application) {
      return res.status(404).render("errors/404", {
        error: lang.errorMessages.notFound
      });
    }

    // Get rejection reasons from session
    const sessionReasons = req.session?.rejectionReasons || {};
    const selectedReasons = sessionReasons.selectedReasons || [];
    const reasonsList = selectedReasons.map((key: string) => lang.reasons[key as keyof typeof lang.reasons]);

    res.render("media-account-rejection-confirmation/index", {
      pageTitle: lang.pageTitle,
      tableHeaders: lang.tableHeaders,
      reasonsHeading: lang.reasonsHeading,
      viewLinkText: lang.viewLinkText,
      whatHappensNextHeading: lang.whatHappensNextHeading,
      whatHappensNextText: lang.whatHappensNextText,
      returnLink: lang.returnLink,
      application,
      reasonsList
    });
  } catch (_error) {
    res.render("media-account-rejection-confirmation/index", {
      pageTitle: lang.pageTitle,
      error: lang.errorMessages.loadFailed,
      application: null
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), getHandler];
