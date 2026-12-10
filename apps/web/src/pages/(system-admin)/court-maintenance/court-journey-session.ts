import type { CourtFieldError, CourtJourneyMode, CourtJourneyState, CourtSaveResult } from "@hmcts/system-admin-pages";
import { courtMaintenanceCy, courtMaintenanceEn, withLocale } from "@hmcts/system-admin-pages";
import type { Request, Response } from "express";

const STATE_KEY = { add: "addCourt", update: "updateCourt" } as const;
const SUCCESS_KEY = { add: "addCourtSuccess", update: "updateCourtSuccess" } as const;
const COURT_NOT_FOUND_TEMPLATE = "update-court-search/court-not-found";

export function getLocale(res: Response): string {
  return res.locals.locale === "cy" ? "cy" : "en";
}

export function getJourneyState(req: Request, mode: CourtJourneyMode): CourtJourneyState | undefined {
  return req.session[STATE_KEY[mode]];
}

export function setJourneyState(req: Request, mode: CourtJourneyMode, state: CourtJourneyState): void {
  req.session[STATE_KEY[mode]] = state;
}

export function clearJourneyState(req: Request, mode: CourtJourneyMode): void {
  delete req.session[STATE_KEY[mode]];
}

export function getSaveResult(req: Request, mode: CourtJourneyMode): CourtSaveResult | undefined {
  return req.session[SUCCESS_KEY[mode]];
}

export function setSaveResult(req: Request, mode: CourtJourneyMode, result: CourtSaveResult): void {
  req.session[SUCCESS_KEY[mode]] = result;
}

export function clearSaveResult(req: Request, mode: CourtJourneyMode): void {
  delete req.session[SUCCESS_KEY[mode]];
}

// A failed submit redirects back to its page instead of rendering the POST response. Otherwise the error page stays in
// the browser history as a POST, and going Back to it from the next page shows "Confirm Form Resubmission".
// The errors are kept as an array under a key ending in "Errors", which is how the audit middleware recognises a
// redirect as a validation error rather than a cancellation
export function redirectWithFormErrors<T>(req: Request, res: Response, path: string, data: T, errors: CourtFieldError[]): void {
  req.session.courtFormErrors = errors;
  req.session.courtFormData = { path, data };
  redirectToPage(req, res, path);
}

// Read once: a refresh or a later visit to the page shows the saved answers, not the failed submit
export function takeFormErrors<T>(req: Request, path: string): CourtFormErrors<T> | undefined {
  const errors = req.session.courtFormErrors;
  const formData = req.session.courtFormData;
  delete req.session.courtFormErrors;
  delete req.session.courtFormData;
  if (!errors || !formData || formData.path !== path) {
    return undefined;
  }
  return { data: formData.data as T, errors };
}

export function redirectToPage(req: Request, res: Response, path: string): void {
  res.redirect(303, withLocale(withChangeFlag(req, path), getLocale(res)));
}

export function withChangeFlag(req: Request, path: string): string {
  return isChangingAnswer(req) ? `${path}?change=true` : path;
}

// The flag is only ever read as a boolean, never as a redirect target
export function isChangingAnswer(req: Request): boolean {
  return req.query.change === "true" || req.body?.change === "true";
}

// Written to the session store straight away, not at the end of the request, so a second submit already in flight
// reads the change instead of the copy this request started with
export function saveSessionNow(req: Request): Promise<void> {
  return new Promise((resolve, reject) => req.session.save((error) => (error ? reject(error) : resolve())));
}

// Nothing was saved, so the audit middleware must not record the request as a completed action
export function renderCourtNotFound(req: Request, res: Response): void {
  req.auditMetadata = { shouldLog: false };
  clearJourneyState(req, "update");
  const t = getLocale(res) === "cy" ? courtMaintenanceCy : courtMaintenanceEn;
  res.status(404).render(COURT_NOT_FOUND_TEMPLATE, {
    en: courtMaintenanceEn.courtNotFound,
    cy: courtMaintenanceCy.courtNotFound,
    t
  });
}

export interface CourtFormErrors<T> {
  data: T;
  errors: CourtFieldError[];
}
