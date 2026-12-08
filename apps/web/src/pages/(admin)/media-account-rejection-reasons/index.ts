import { getApplicationById } from "@hmcts/admin-pages";
import { requireRole, USER_ROLES } from "@hmcts/auth";
import "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy as rejectReasonsCy } from "./cy.js";
import { en as rejectReasonsEn } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const lang = req.query.lng === "cy" ? rejectReasonsCy : rejectReasonsEn;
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

    // Clear any stale rejection reasons from a previous application
    delete req.session.rejectionReasons;
    const selectedReasons = {};

    res.render("media-account-rejection-reasons/index", {
      pageTitle: lang.pageTitle,
      selectAllText: lang.selectAllText,
      checkboxLegend: lang.checkboxLegend,
      reasons: lang.reasons,
      continueButton: lang.continueButton,
      id,
      selectedReasons,
      hideLanguageToggle: true
    });
  } catch (_error) {
    res.render("media-account-rejection-reasons/index", {
      pageTitle: lang.pageTitle,
      error: lang.errorMessages.loadFailed,
      hideLanguageToggle: true
    });
  }
};

const postHandler = async (req: Request, res: Response) => {
  const lang = req.query.lng === "cy" ? rejectReasonsCy : rejectReasonsEn;
  const id = typeof req.query.applicantId === "string" ? req.query.applicantId : undefined;

  if (!id) {
    return res.status(400).render("errors/400");
  }

  // Collect selected reasons
  const selectedReasons: string[] = [];
  if (req.body.notAccredited) selectedReasons.push("notAccredited");
  if (req.body.invalidId) selectedReasons.push("invalidId");
  if (req.body.detailsMismatch) selectedReasons.push("detailsMismatch");

  // Validate that at least one reason is selected
  if (selectedReasons.length === 0) {
    return res.render("media-account-rejection-reasons/index", {
      pageTitle: lang.pageTitle,
      selectAllText: lang.selectAllText,
      checkboxLegend: lang.checkboxLegend,
      reasons: lang.reasons,
      continueButton: lang.continueButton,
      id,
      selectedReasons: req.body,
      errors: [{ text: lang.errorMessages.selectAtLeastOne, href: "#notAccredited" }],
      hideLanguageToggle: true
    });
  }

  // Store reasons in session for the confirmation page
  req.session.rejectionReasons = {
    notAccredited: req.body.notAccredited,
    invalidId: req.body.invalidId,
    detailsMismatch: req.body.detailsMismatch,
    selectedReasons
  };

  // Redirect to confirmation page
  res.redirect(`/media-account-rejection?applicantId=${encodeURIComponent(id)}&lng=${req.query.lng || "en"}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), postHandler];
