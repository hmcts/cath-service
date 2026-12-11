import { approveApplication, getApplicationById } from "@hmcts/admin-pages";
import { getGraphApiAccessToken, requireRole, USER_ROLES } from "@hmcts/auth";
import { extractNotifyError, sendMediaDuplicateAccountEmail, sendMediaNewAccountEmail } from "@hmcts/notification";
import "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { cy as approveCy } from "./cy.js";
import { en as approveEn } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const lang = req.query.lng === "cy" ? approveCy : approveEn;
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

    res.render("media-account-approval/index", {
      pageTitle: lang.pageTitle,
      subheading: lang.subheading,
      tableHeaders: lang.tableHeaders,
      proofOfIdText: lang.proofOfIdText,
      viewProofOfId: lang.viewProofOfId,
      viewProofOfIdHidden: lang.viewProofOfIdHidden,
      fileNotAvailable: lang.fileNotAvailable,
      radioLegend: lang.radioLegend,
      radioOptions: lang.radioOptions,
      continueButton: lang.continueButton,
      application,
      proofOfIdFilename: application.proofOfIdOriginalName,
      hideLanguageToggle: true
    });
  } catch (_error) {
    res.render("media-account-approval/index", {
      pageTitle: lang.pageTitle,
      error: lang.errorMessages.loadFailed,
      application: null,
      hideLanguageToggle: true
    });
  }
};

const postHandler = async (req: Request, res: Response) => {
  const lang = req.query.lng === "cy" ? approveCy : approveEn;
  const id = typeof req.query.applicantId === "string" ? req.query.applicantId : undefined;
  const { confirm } = req.body;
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

    if (!confirm) {
      return res.render("media-account-approval/index", {
        pageTitle: lang.pageTitle,
        subheading: lang.subheading,
        tableHeaders: lang.tableHeaders,
        proofOfIdText: lang.proofOfIdText,
        viewProofOfId: lang.viewProofOfId,
        viewProofOfIdHidden: lang.viewProofOfIdHidden,
        fileNotAvailable: lang.fileNotAvailable,
        radioLegend: lang.radioLegend,
        radioOptions: lang.radioOptions,
        continueButton: lang.continueButton,
        application,
        proofOfIdFilename: application.proofOfIdOriginalName,
        errors: [{ text: lang.errorMessages.selectOption, href: "#confirm" }]
      });
    }

    if (confirm === "no") {
      return res.redirect(`/media-account-review?applicantId=${encodeURIComponent(id)}`);
    }

    const accessToken = await getGraphApiAccessToken();
    const { isNewUser } = await approveApplication(id, accessToken);

    try {
      if (isNewUser) {
        await sendMediaNewAccountEmail({ email: application.email, fullName: application.name });
      } else {
        await sendMediaDuplicateAccountEmail({ email: application.email, fullName: application.name });
      }
    } catch (error) {
      const { status, message } = extractNotifyError(error);
      console.error(`Failed to send confirmation email: ${status} ${message}`);
    }

    res.redirect(`/media-account-approval-confirmation?applicantId=${encodeURIComponent(id)}`);
  } catch (error) {
    console.error("Failed to approve media application:", error);
    const application = await getApplicationById(id).catch(() => null);
    const errorMessage =
      error instanceof Error && error.message === "Application has already been reviewed"
        ? lang.errorMessages.alreadyReviewed
        : lang.errorMessages.azureAdFailed;

    res.render("media-account-approval/index", {
      pageTitle: lang.pageTitle,
      error: errorMessage,
      subheading: lang.subheading,
      tableHeaders: lang.tableHeaders,
      proofOfIdText: lang.proofOfIdText,
      viewProofOfId: lang.viewProofOfId,
      viewProofOfIdHidden: lang.viewProofOfIdHidden,
      fileNotAvailable: lang.fileNotAvailable,
      radioLegend: lang.radioLegend,
      radioOptions: lang.radioOptions,
      continueButton: lang.continueButton,
      application,
      proofOfIdFilename: application?.proofOfIdOriginalName,
      hideLanguageToggle: true
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), postHandler];
