import { approveApplication, getApplicationById } from "@hmcts/admin-pages";
import { getGraphApiAccessToken, requireRole, USER_ROLES } from "@hmcts/auth";
import { extractNotifyError, sendMediaDuplicateAccountEmail, sendMediaNewAccountEmail } from "@hmcts/notification";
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

    res.render("media-account-approval/index", {
      pageTitle: en.pageTitle,
      subheading: en.subheading,
      tableHeaders: en.tableHeaders,
      proofOfIdText: en.proofOfIdText,
      viewProofOfId: en.viewProofOfId,
      viewProofOfIdHidden: en.viewProofOfIdHidden,
      fileNotAvailable: en.fileNotAvailable,
      radioLegend: en.radioLegend,
      radioOptions: en.radioOptions,
      continueButton: en.continueButton,
      application,
      proofOfIdFilename: application.proofOfIdOriginalName
    });
  } catch (error) {
    console.error("Failed to load media application for approval:", error instanceof Error ? error.message : "unknown error");
    res.render("media-account-approval/index", {
      pageTitle: en.pageTitle,
      error: en.errorMessages.loadFailed,
      application: null
    });
  }
};

const postHandler = async (req: Request, res: Response) => {
  const id = typeof req.query.applicantId === "string" ? req.query.applicantId : undefined;
  const { confirm } = req.body;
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

    if (!confirm) {
      return res.render("media-account-approval/index", {
        pageTitle: en.pageTitle,
        subheading: en.subheading,
        tableHeaders: en.tableHeaders,
        proofOfIdText: en.proofOfIdText,
        viewProofOfId: en.viewProofOfId,
        viewProofOfIdHidden: en.viewProofOfIdHidden,
        fileNotAvailable: en.fileNotAvailable,
        radioLegend: en.radioLegend,
        radioOptions: en.radioOptions,
        continueButton: en.continueButton,
        application,
        proofOfIdFilename: application.proofOfIdOriginalName,
        errors: [{ text: en.errorMessages.selectOption, href: "#confirm" }]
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
      error instanceof Error && error.message === "Application has already been reviewed" ? en.errorMessages.alreadyReviewed : en.errorMessages.azureAdFailed;

    res.render("media-account-approval/index", {
      pageTitle: en.pageTitle,
      error: errorMessage,
      subheading: en.subheading,
      tableHeaders: en.tableHeaders,
      proofOfIdText: en.proofOfIdText,
      viewProofOfId: en.viewProofOfId,
      viewProofOfIdHidden: en.viewProofOfIdHidden,
      fileNotAvailable: en.fileNotAvailable,
      radioLegend: en.radioLegend,
      radioOptions: en.radioOptions,
      continueButton: en.continueButton,
      application,
      proofOfIdFilename: application?.proofOfIdOriginalName
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.INTERNAL_ADMIN_CTSC]), postHandler];
