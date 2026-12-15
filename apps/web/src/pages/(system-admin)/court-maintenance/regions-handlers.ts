import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { CourtFieldError, CourtJourneyMode } from "@hmcts/system-admin-pages";
import {
  buildCourtRegionItems,
  buildErrorSummary,
  COURT_JOURNEY_PATHS,
  getBackLinkPath,
  getJourneyGuardRedirect,
  getNextStepPath,
  getStepErrors,
  listRegions,
  saveStepAnswers,
  toIdArray,
  validateRegionsStep
} from "@hmcts/system-admin-pages";
import { noStore } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import { getJourneyState, isChangingAnswer, redirectWithFormErrors, setJourneyState, takeFormErrors } from "./court-journey-session.js";
import type { CourtStepPageContent } from "./details-handlers.js";

const TEMPLATE = "add-court-regions/index";

export function createCourtRegionsHandlers(mode: CourtJourneyMode, t: CourtStepPageContent) {
  const getHandler = async (req: Request, res: Response) => {
    const state = getJourneyState(req, mode);
    const redirect = getJourneyGuardRedirect(mode, state, "regions");
    if (redirect || !state) {
      return res.redirect(redirect ?? COURT_JOURNEY_PATHS[mode].start);
    }

    const formErrors = takeFormErrors<number[]>(req, COURT_JOURNEY_PATHS[mode].regions);
    await renderPage(req, res, formErrors?.data ?? state.regionIds ?? [], formErrors?.errors ?? getStepErrors(state.pendingErrors, "regions"));
  };

  const postHandler = async (req: Request, res: Response) => {
    const state = getJourneyState(req, mode);
    const redirect = getJourneyGuardRedirect(mode, state, "regions");
    if (redirect || !state) {
      return res.redirect(redirect ?? COURT_JOURNEY_PATHS[mode].start);
    }

    const regionIds = toIdArray(req.body?.regionIds);
    const errors = await validateRegionsStep(regionIds);
    if (errors.length > 0) {
      return redirectWithFormErrors(req, res, COURT_JOURNEY_PATHS[mode].regions, regionIds, errors);
    }

    const nextState = saveStepAnswers(state, "regions", { regionIds });
    setJourneyState(req, mode, nextState);

    res.redirect(getNextStepPath(mode, nextState, "regions", isChangingAnswer(req)));
  };

  async function renderPage(req: Request, res: Response, selectedIds: number[], errors: CourtFieldError[]) {
    const isChanging = isChangingAnswer(req);
    const summary = buildErrorSummary(errors, t);

    res.render(TEMPLATE, {
      t,
      mode,
      items: buildCourtRegionItems(await listRegions(), selectedIds),
      errors: summary.errorList.length > 0 ? summary.errorList : undefined,
      fieldErrors: summary.fieldErrors,
      isChanging,
      backLink: getBackLinkPath(mode, "regions", isChanging)
    });
  }

  return {
    GET: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), getHandler] as RequestHandler[],
    POST: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), postHandler] as RequestHandler[]
  };
}
