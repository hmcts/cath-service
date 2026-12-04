import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { CourtJourneyMode } from "@hmcts/system-admin-pages";
import { REFERENCE_DATA_PATH, withLocale } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { getLocale, getSaveResult } from "./court-journey-session.js";
import type { PageContent } from "./details-handlers.js";

const TEMPLATE = "add-court-success/index";

// The result stays in the session after it is read, so a refresh or a language switch shows the same panel without saving again
export function createCourtSuccessHandlers(mode: CourtJourneyMode, content: PageContent<CourtSuccessPageContent>) {
  const getHandler = async (req: Request, res: Response) => {
    const locale = getLocale(res);
    const result = getSaveResult(req, mode);
    if (!result) {
      return res.redirect(withLocale(REFERENCE_DATA_PATH, locale));
    }

    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    const t = locale === "cy" ? content.cy : content.en;
    res.render(TEMPLATE, {
      en: content.en,
      cy: content.cy,
      t,
      courtName: locale === "cy" ? result.welshName : result.name,
      locationIdText: t.locationIdText(result.locationId),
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
  locationIdText: (locationId: number) => string;
  noReferenceText: string;
  anotherCourtLinkText: string;
  anotherCourtLinkHref: string;
  backToReferenceDataText: string;
}
