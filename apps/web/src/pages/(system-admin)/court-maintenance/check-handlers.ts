import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { CourtExistingReference, CourtFieldError, CourtJourneyMode, CourtJourneyState, CourtSaveOutcome } from "@hmcts/system-admin-pages";
import {
  AuditLogAction,
  buildChangeHref,
  buildCheckAnswerRows,
  buildErrorSummary,
  COURT_JOURNEY_PATHS,
  createCourt,
  getBackLinkPath,
  getCourtReferences,
  getFirstErrorStep,
  getJourneyGuardRedirect,
  listJurisdictionsWithSubJurisdictions,
  listRegions,
  updateCourt,
  withLocale
} from "@hmcts/system-admin-pages";
import { noStore } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import {
  clearJourneyState,
  getJourneyState,
  getLocale,
  redirectWithFormErrors,
  renderCourtNotFound,
  saveSessionNow,
  setJourneyState,
  setSaveResult,
  takeFormErrors
} from "./court-journey-session.js";
import type { CourtStepPageContent, PageContent } from "./details-handlers.js";

const TEMPLATE = "add-court-check/index";
const SAVE_FAILED: CourtFieldError = { field: "save", key: "saveFailed" };

export function createCourtCheckHandlers(mode: CourtJourneyMode, content: PageContent<CourtCheckPageContent>) {
  const getHandler = async (req: Request, res: Response) => {
    const state = getJourneyState(req, mode);
    const redirect = getJourneyGuardRedirect(mode, state, "check");
    if (redirect || !state) {
      return res.redirect(withLocale(redirect ?? COURT_JOURNEY_PATHS[mode].start, getLocale(res)));
    }

    // Errors from an earlier submit are only for the step they were sent to. If the admin comes back here without fixing
    // them, a later Change link must not send them to that step again; the next submit validates everything anyway
    const checkErrors = takeFormErrors<null>(req, COURT_JOURNEY_PATHS[mode].check)?.errors ?? [];
    if (state.pendingErrors) {
      setJourneyState(req, mode, { ...state, pendingErrors: undefined });
    }

    const existingReferences = await loadExistingReferences(state);
    if (!existingReferences) {
      return renderCourtNotFound(req, res);
    }

    await renderPage(res, state, existingReferences, checkErrors);
  };

  const postHandler = async (req: Request, res: Response) => {
    const locale = getLocale(res);
    const state = getJourneyState(req, mode);
    // Without JavaScript, preventDoubleClick cannot stop a second submit. The first submit has already taken the journey,
    // so the second shows the success page for the first one's save instead of saving again
    if (!state) {
      req.auditMetadata = { shouldLog: false };
      return res.redirect(303, withLocale(COURT_JOURNEY_PATHS[mode].success, locale));
    }
    const redirect = getJourneyGuardRedirect(mode, state, "check");
    if (redirect) {
      return res.redirect(withLocale(redirect, locale));
    }

    clearJourneyState(req, mode);
    await saveSessionNow(req);
    const outcome = await saveCourt(state);

    if (!outcome.ok) {
      if (outcome.errors.some((error) => error.key === "courtNotFound")) {
        return renderCourtNotFound(req, res);
      }
      const errorStep = getFirstErrorStep(outcome.errors);
      if (!errorStep || errorStep === "check") {
        setJourneyState(req, mode, state);
        return redirectWithFormErrors(req, res, COURT_JOURNEY_PATHS[mode].check, null, outcome.errors);
      }
      setJourneyState(req, mode, { ...state, pendingErrors: outcome.errors });
      return res.redirect(withLocale(buildChangeHref(mode, errorStep), locale));
    }

    const { result } = outcome;
    req.auditMetadata = {
      shouldLog: true,
      action: mode === "add" ? AuditLogAction.ADD_COURT : AuditLogAction.UPDATE_COURT,
      entityInfo: `Name: ${result.name}, Location ID: ${result.locationId}`
    };
    setSaveResult(req, mode, result);

    res.redirect(303, withLocale(COURT_JOURNEY_PATHS[mode].success, locale));
  };

  async function saveCourt(state: CourtJourneyState): Promise<CourtSaveOutcome> {
    try {
      return mode === "add" ? await createCourt(state) : await updateCourt(state);
    } catch (error) {
      console.error(`Failed to save court ${state.locationId}:`, error instanceof Error ? error.message : "unknown error");
      return { ok: false, errors: [SAVE_FAILED] };
    }
  }

  async function loadExistingReferences(state: CourtJourneyState): Promise<CourtExistingReference[] | null> {
    if (mode === "add") {
      return [];
    }
    return state.locationId === undefined ? null : getCourtReferences(state.locationId);
  }

  async function renderPage(res: Response, state: CourtJourneyState, existingReferences: CourtExistingReference[], errors: CourtFieldError[]) {
    const locale = getLocale(res);
    const t = locale === "cy" ? content.cy : content.en;
    const [regions, jurisdictions] = await Promise.all([listRegions(), listJurisdictionsWithSubJurisdictions()]);
    const summary = buildErrorSummary(errors, t);

    res.render(TEMPLATE, {
      en: content.en,
      cy: content.cy,
      t,
      mode,
      rows: buildCheckAnswerRows(state, mode, { regions, jurisdictions, existingReferences, locale }, t),
      errors: summary.errorList.length > 0 ? summary.errorList : undefined,
      backLink: getBackLinkPath(mode, "check", false)
    });
  }

  return {
    GET: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), getHandler] as RequestHandler[],
    POST: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), postHandler] as RequestHandler[]
  };
}

export interface CourtCheckPageContent extends CourtStepPageContent {
  submitButton: string;
}
