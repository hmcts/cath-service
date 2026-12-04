import { requireRole, USER_ROLES } from "@hmcts/auth";
import { COURT_JOURNEY_PATHS, loadCourtForUpdate, withLocale } from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { clearSaveResult, getLocale, setJourneyState } from "../court-maintenance/court-journey-session.js";
import { cy } from "./cy.js";
import { en } from "./en.js";

const MIN_SEARCH_LENGTH = 3;
const WHOLE_NUMBER_REGEX = /^\d+$/;

const getHandler = async (req: Request, res: Response) => {
  const t = getLocale(res) === "cy" ? cy : en;
  const errors = req.session.updateCourtSearchErrors;
  delete req.session.updateCourtSearchErrors;

  res.render("update-court-search/index", { en, cy, t, errors });
};

const postHandler = async (req: Request, res: Response) => {
  const locale = getLocale(res);
  const t = locale === "cy" ? cy : en;
  const locationIdInput = String(req.body?.locationId ?? "").trim();
  const displayValue = String(req.body?.["location-search-display"] ?? "").trim();

  const redirectWithError = (text: string) => {
    req.session.updateCourtSearchErrors = [{ text, href: "#location-search" }];
    return res.redirect(withLocale(COURT_JOURNEY_PATHS.update.start, locale));
  };

  if (locationIdInput === "") {
    return redirectWithError(displayValue.length >= MIN_SEARCH_LENGTH ? t.locationNotFound : t.locationNameRequired);
  }
  if (!WHOLE_NUMBER_REGEX.test(locationIdInput)) {
    return redirectWithError(t.locationNotFound);
  }

  const state = await loadCourtForUpdate(Number(locationIdInput));
  if (!state) {
    return redirectWithError(t.locationNotFound);
  }

  clearSaveResult(req, "update");
  setJourneyState(req, "update", state);
  res.redirect(withLocale(COURT_JOURNEY_PATHS.update.details, locale));
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler];
