import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { CourtFieldError, CourtJourneyMode } from "@hmcts/system-admin-pages";
import {
  buildCourtSubJurisdictionGroups,
  buildErrorSummary,
  COURT_JOURNEY_PATHS,
  getBackLinkPath,
  getJourneyGuardRedirect,
  getNextStepPath,
  getStepErrors,
  listJurisdictionsWithSubJurisdictions,
  saveStepAnswers,
  toIdArray,
  validateSubJurisdictionsStep
} from "@hmcts/system-admin-pages";
import { noStore } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { getJourneyState, isChangingAnswer, redirectWithFormErrors, setJourneyState, takeFormErrors } from "./court-journey-session.js";
import type { CourtStepPageContent } from "./details-handlers.js";

const TEMPLATE = "add-court-sub-jurisdictions/index";

export function createCourtSubJurisdictionsHandlers(mode: CourtJourneyMode, t: CourtStepPageContent) {
  const getHandler = async (req: Request, res: Response) => {
    const state = getJourneyState(req, mode);
    const redirect = getJourneyGuardRedirect(mode, state, "subJurisdictions");
    if (redirect || !state) {
      return res.redirect(redirect ?? COURT_JOURNEY_PATHS[mode].start);
    }

    const formErrors = takeFormErrors<number[]>(req, COURT_JOURNEY_PATHS[mode].subJurisdictions);
    await renderPage(
      req,
      res,
      formErrors?.data ?? state.subJurisdictionIds ?? [],
      formErrors?.errors ?? getStepErrors(state.pendingErrors, "subJurisdictions")
    );
  };

  const postHandler = async (req: Request, res: Response) => {
    const state = getJourneyState(req, mode);
    const redirect = getJourneyGuardRedirect(mode, state, "subJurisdictions");
    if (redirect || !state) {
      return res.redirect(redirect ?? COURT_JOURNEY_PATHS[mode].start);
    }

    const subJurisdictionIds = toIdArray(req.body?.subJurisdictionIds);
    const errors = await validateSubJurisdictionsStep(subJurisdictionIds);
    if (errors.length > 0) {
      return redirectWithFormErrors(req, res, COURT_JOURNEY_PATHS[mode].subJurisdictions, subJurisdictionIds, errors);
    }

    const nextState = saveStepAnswers(state, "subJurisdictions", { subJurisdictionIds });
    setJourneyState(req, mode, nextState);

    res.redirect(getNextStepPath(mode, nextState, "subJurisdictions", isChangingAnswer(req)));
  };

  async function renderPage(req: Request, res: Response, selectedIds: number[], errors: CourtFieldError[]) {
    const isChanging = isChangingAnswer(req);
    const groups = buildCourtSubJurisdictionGroups(await listJurisdictionsWithSubJurisdictions(), selectedIds);
    const summary = buildErrorSummary(errors, t, groups[0]?.jurisdictionId);

    res.render(TEMPLATE, {
      t,
      mode,
      groups,
      errors: summary.errorList.length > 0 ? summary.errorList : undefined,
      fieldErrors: summary.fieldErrors,
      isChanging,
      backLink: getBackLinkPath(mode, "subJurisdictions", isChanging)
    });
  }

  return {
    GET: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), getHandler] as RequestHandler[],
    POST: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), postHandler] as RequestHandler[]
  };
}
