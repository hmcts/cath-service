import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { CourtJourneyMode } from "@hmcts/system-admin-pages";
import { REFERENCE_DATA_PATH } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { getSaveResult } from "./court-journey-session.js";

const TEMPLATE = "add-court-success/index";

// The result stays in the session after it is read, so a refresh shows the same panel without saving again
export function createCourtSuccessHandlers(mode: CourtJourneyMode, t: CourtSuccessPageContent) {
  const getHandler = async (req: Request, res: Response) => {
    const result = getSaveResult(req, mode);
    if (!result) {
      return res.redirect(REFERENCE_DATA_PATH);
    }

    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    res.render(TEMPLATE, {
      t,
      courtName: result.name,
      hasReference: result.hasReference,
      referenceDataLink: REFERENCE_DATA_PATH
    });
  };

  return {
    GET: [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler] as RequestHandler[]
  };
}

export interface CourtSuccessPageContent {
  pageTitle: string;
  panelTitle: string;
  noReferenceText: string;
  anotherCourtLinkText: string;
  anotherCourtLinkHref: string;
  backToReferenceDataText: string;
}
