import { requireRole, USER_ROLES } from "@hmcts/auth";
import { COURT_JOURNEY_PATHS, loadCourtForUpdate, parseLocationId } from "@hmcts/system-admin-pages";
import { noStore } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { clearSaveResult, setJourneyState } from "../court-maintenance/court-journey-session.js";
import { en } from "./en.js";

const MIN_SEARCH_LENGTH = 3;

const getHandler = async (req: Request, res: Response) => {
  const errors = req.session.updateCourtSearchErrors;
  delete req.session.updateCourtSearchErrors;

  res.render("update-court-search/index", { t: en, errors });
};

const postHandler = async (req: Request, res: Response) => {
  const locationIdInput = String(req.body?.locationId ?? "").trim();
  const displayValue = String(req.body?.["location-search-display"] ?? "").trim();

  const redirectWithError = (text: string) => {
    req.session.updateCourtSearchErrors = [{ text, href: "#location-search" }];
    return res.redirect(COURT_JOURNEY_PATHS.update.start);
  };

  if (locationIdInput === "") {
    return redirectWithError(displayValue.length >= MIN_SEARCH_LENGTH ? en.locationNotFound : en.locationNameRequired);
  }
  const locationId = parseLocationId(locationIdInput);
  const state = locationId === null ? null : await loadCourtForUpdate(locationId);
  if (!state) {
    return redirectWithError(en.locationNotFound);
  }

  clearSaveResult(req, "update");
  setJourneyState(req, "update", state);
  res.redirect(COURT_JOURNEY_PATHS.update.details);
};

export const GET: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), getHandler];
export const POST: RequestHandler[] = [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), postHandler];
