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

    // Clear any stale rejection reasons from a previous application
    delete req.session.rejectionReasons;
    const selectedReasons = {};

    res.render("media-account-rejection-reasons/index", {
      pageTitle: en.pageTitle,
      selectAllText: en.selectAllText,
      checkboxLegend: en.checkboxLegend,
      reasons: en.reasons,
      continueButton: en.continueButton,
      id,
      selectedReasons
    });
  } catch (error) {
    console.error("Failed to load media application for rejection reasons:", error instanceof Error ? error.message : "unknown error");
    res.render("media-account-rejection-reasons/index", {
      pageTitle: en.pageTitle,
      error: en.errorMessages.loadFailed
    });
  }
};

const postHandler = async (req: Request, res: Response) => {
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
      pageTitle: en.pageTitle,
      selectAllText: en.selectAllText,
      checkboxLegend: en.checkboxLegend,
      reasons: en.reasons,
      continueButton: en.continueButton,
      id,
      selectedReasons: req.body,
      errors: [{ text: en.errorMessages.selectAtLeastOne, href: "#notAccredited" }]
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
  res.redirect(`/media-account-rejection?applicantId=${encodeURIComponent(id)}`);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), postHandler];
