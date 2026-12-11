import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { CourtDetailsInput, CourtFieldError, CourtJourneyMode, CourtJourneyState, CourtMaintenanceContent } from "@hmcts/system-admin-pages";
import {
  buildErrorSummary,
  COURT_JOURNEY_PATHS,
  getBackLinkPath,
  getHighestLocationId,
  getJourneyGuardRedirect,
  getNextStepPath,
  getStepErrors,
  parseCourtDetailsForm,
  saveStepAnswers,
  validateCourtDetailsStep,
  withLocale
} from "@hmcts/system-admin-pages";
import { noStore } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import {
  clearSaveResult,
  getJourneyState,
  getLocale,
  isChangingAnswer,
  redirectWithFormErrors,
  renderCourtNotFound,
  setJourneyState,
  takeFormErrors
} from "./court-journey-session.js";

const TEMPLATE = "add-court-details/index";

export function createCourtDetailsHandlers(mode: CourtJourneyMode, content: PageContent<CourtDetailsPageContent>) {
  const getHandler = async (req: Request, res: Response) => {
    const locale = getLocale(res);

    if (mode === "add" && req.query.new === "true") {
      clearSaveResult(req, "add");
      setJourneyState(req, "add", { completedSteps: [] });
      return res.redirect(withLocale(COURT_JOURNEY_PATHS.add.details, locale));
    }
    if (mode === "add" && !getJourneyState(req, "add")) {
      setJourneyState(req, "add", { completedSteps: [] });
    }

    const state = getJourneyState(req, mode);
    const redirect = getJourneyGuardRedirect(mode, state, "details");
    if (redirect || !state) {
      return res.redirect(withLocale(redirect ?? COURT_JOURNEY_PATHS[mode].start, locale));
    }

    const formErrors = takeFormErrors<CourtDetailsInput>(req, COURT_JOURNEY_PATHS[mode].details);
    await renderPage(req, res, state, formErrors?.data ?? toFormData(state), formErrors?.errors ?? getStepErrors(state.pendingErrors, "details"));
  };

  const postHandler = async (req: Request, res: Response) => {
    const locale = getLocale(res);
    const state = getJourneyState(req, mode);
    const redirect = getJourneyGuardRedirect(mode, state, "details");
    if (redirect || !state) {
      return res.redirect(withLocale(redirect ?? COURT_JOURNEY_PATHS[mode].start, locale));
    }

    const input = parseCourtDetailsForm(req.body ?? {}, mode);
    const errors = await validateCourtDetailsStep(input, mode, state.locationId);

    if (errors.some((error) => error.key === "courtNotFound")) {
      return renderCourtNotFound(req, res);
    }
    if (errors.length > 0) {
      return redirectWithFormErrors(req, res, COURT_JOURNEY_PATHS[mode].details, input, errors);
    }

    const answers =
      mode === "add"
        ? { locationId: Number(input.locationIdInput), locationIdInput: input.locationIdInput, ...namesAndContact(input) }
        : namesAndContact(input);
    const nextState = saveStepAnswers(state, "details", answers);
    setJourneyState(req, mode, nextState);

    res.redirect(withLocale(getNextStepPath(mode, nextState, "details", isChangingAnswer(req)), locale));
  };

  async function renderPage(req: Request, res: Response, state: CourtJourneyState, data: CourtDetailsInput, errors: CourtFieldError[]) {
    const t = getLocale(res) === "cy" ? content.cy : content.en;
    const isChanging = isChangingAnswer(req);
    const highestLocationId = mode === "add" ? await getHighestLocationId() : null;
    const summary = buildErrorSummary(errors, t);

    res.render(TEMPLATE, {
      en: content.en,
      cy: content.cy,
      t,
      mode,
      heading: t.heading(state.originalName ?? ""),
      locationIdHint: highestLocationId === null ? t.details.locationIdHintNone : t.details.locationIdHint(highestLocationId),
      locationId: state.locationId,
      data,
      errors: summary.errorList.length > 0 ? summary.errorList : undefined,
      fieldErrors: summary.fieldErrors,
      isChanging,
      backLink: getBackLinkPath(mode, "details", isChanging)
    });
  }

  return {
    GET: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), getHandler] as RequestHandler[],
    POST: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), postHandler] as RequestHandler[]
  };
}

function toFormData(state: CourtJourneyState): CourtDetailsInput {
  return {
    locationIdInput: state.locationIdInput ?? (state.locationId === undefined ? "" : String(state.locationId)),
    name: state.name ?? "",
    welshName: state.welshName ?? "",
    email: state.email ?? "",
    contactNo: state.contactNo ?? ""
  };
}

function namesAndContact(input: CourtDetailsInput) {
  return { name: input.name, welshName: input.welshName, email: input.email, contactNo: input.contactNo };
}

export interface PageContent<T> {
  en: T;
  cy: T;
}

export interface CourtStepPageContent extends CourtMaintenanceContent {
  pageTitle: string;
}

export interface CourtDetailsPageContent extends CourtStepPageContent {
  heading: (courtName: string) => string;
}
