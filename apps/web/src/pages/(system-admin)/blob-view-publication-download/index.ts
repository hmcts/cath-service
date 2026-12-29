import { requireRole, USER_ROLES } from "@hmcts/auth";
import { getArtefactMetadata, getFlatFileUrl } from "@hmcts/publication";
import "@hmcts/web-core";
import { buildResendButtons, formatDateTime } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { en } from "./en.js";

const getHandler = async (req: Request, res: Response) => {
  const artefactId = req.query.artefactId as string;

  if (!artefactId) {
    return res.redirect("/blob-view-locations");
  }

  try {
    const metadata = await getArtefactMetadata(artefactId);
    const flatFileUrl = await getFlatFileUrl(artefactId);

    if (!metadata) {
      return res.render("blob-view-publication-download/index", {
        ...en,
        error: en.flatFileError
      });
    }

    res.render("blob-view-publication-download/index", {
      ...en,
      metadata,
      resendButtons: buildResendButtons(artefactId, {
        resubmit: en.resubmitButton,
        courtel: en.sendToCourtelButton,
        "third-party": en.sendToThirdPartyButton,
        email: en.sendSubscriptionEmailButton
      }),
      flatFileUrl,
      formatDateTime
    });
  } catch (error) {
    console.error("Error loading flat file:", error);
    res.render("blob-view-publication-download/index", {
      ...en,
      error: en.flatFileError
    });
  }
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
