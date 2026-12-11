import { requireRole, USER_ROLES } from "@hmcts/auth";
import type {
  CourtExistingReference,
  CourtFieldError,
  CourtJourneyMode,
  CourtJourneyState,
  CourtReferenceInput,
  ProvenanceFormInput
} from "@hmcts/system-admin-pages";
import {
  buildErrorSummary,
  buildLocationTypeRadios,
  buildProvenanceRadios,
  COURT_JOURNEY_PATHS,
  getBackLinkPath,
  getCourtReferences,
  getJourneyGuardRedirect,
  getLocationTypeName,
  getNextStepPath,
  getProvenanceName,
  getStepErrors,
  parseProvenanceForm,
  saveStepAnswers,
  selectOwnReferenceIds,
  UPDATE_COURT_ADD_PROVENANCE_PATH,
  validateProvenanceStep,
  withLocale
} from "@hmcts/system-admin-pages";
import { noStore } from "@hmcts/web-core";
import type { Request, RequestHandler, Response } from "express";
import {
  getJourneyState,
  getLocale,
  isChangingAnswer,
  redirectToPage,
  redirectWithFormErrors,
  renderCourtNotFound,
  setJourneyState,
  takeFormErrors,
  withChangeFlag
} from "./court-journey-session.js";
import type { CourtStepPageContent, PageContent } from "./details-handlers.js";

const FORM_TEMPLATE = "add-court-provenance/index";
const LIST_TEMPLATE = "update-court-provenance/index";
const LIST_PATH = COURT_JOURNEY_PATHS.update.provenance;
const REMOVE_REFERENCE_ACTION = "remove-reference";
const REMOVE_NEW_REFERENCE_ACTION = "remove-new-reference";
// The list page has no reference fields, so errors sent back from the check page link to the references table
const LIST_ERROR_HREF = "#provenance-references";
const EMPTY_REFERENCE: ProvenanceFormInput = { provenance: "", provenanceLocationId: "", provenanceLocationType: "" };

// The page with the reference fields. In the add journey it is the provenance step and holds the court's one reference;
// in the update journey it is reached from "Add another provenance" and adds one more reference to the list
export function createCourtProvenanceFormHandlers(mode: CourtJourneyMode, content: PageContent<CourtStepPageContent>) {
  const formPath = mode === "add" ? COURT_JOURNEY_PATHS.add.provenance : UPDATE_COURT_ADD_PROVENANCE_PATH;

  const getHandler = async (req: Request, res: Response) => {
    const state = getJourneyState(req, mode);
    const redirect = getJourneyGuardRedirect(mode, state, "provenance");
    if (redirect || !state) {
      return res.redirect(withLocale(redirect ?? COURT_JOURNEY_PATHS[mode].start, getLocale(res)));
    }

    const formErrors = takeFormErrors<ProvenanceFormInput>(req, formPath);
    const savedData = mode === "add" ? (state.newReferences?.[0] ?? EMPTY_REFERENCE) : EMPTY_REFERENCE;
    const savedErrors = mode === "add" ? getStepErrors(state.pendingErrors, "provenance") : [];
    renderForm(req, res, formErrors?.data ?? savedData, formErrors?.errors ?? savedErrors);
  };

  const postHandler = async (req: Request, res: Response) => {
    const locale = getLocale(res);
    const state = getJourneyState(req, mode);
    const redirect = getJourneyGuardRedirect(mode, state, "provenance");
    if (redirect || !state) {
      return res.redirect(withLocale(redirect ?? COURT_JOURNEY_PATHS[mode].start, locale));
    }

    const input = parseProvenanceForm(req.body ?? {});

    if (mode === "add") {
      const errors = await validateProvenanceStep(input);
      if (errors.length > 0) {
        return redirectWithFormErrors(req, res, formPath, input, errors);
      }
      const nextState = saveStepAnswers(state, "provenance", { newReferences: [input] });
      setJourneyState(req, mode, nextState);
      return res.redirect(withLocale(getNextStepPath(mode, nextState, "provenance", isChangingAnswer(req)), locale));
    }

    const existingReferences = state.locationId === undefined ? null : await getCourtReferences(state.locationId);
    if (!existingReferences) {
      return renderCourtNotFound(req, res);
    }

    const newReferences = state.newReferences ?? [];
    const removeReferenceIds = selectOwnReferenceIds(state.removeReferenceIds ?? [], existingReferences);
    const errors = await validateProvenanceStep(input, state.locationId, removeReferenceIds, newReferences);
    if (errors.length > 0) {
      return redirectWithFormErrors(req, res, formPath, input, errors);
    }

    setJourneyState(req, mode, { ...state, newReferences: [...newReferences, input] });
    res.redirect(withLocale(withChangeFlag(req, LIST_PATH), locale));
  };

  function renderForm(req: Request, res: Response, data: ProvenanceFormInput, errors: CourtFieldError[]) {
    const t = getLocale(res) === "cy" ? content.cy : content.en;
    const isChanging = isChangingAnswer(req);
    const summary = buildErrorSummary(errors, t);

    res.render(FORM_TEMPLATE, {
      en: content.en,
      cy: content.cy,
      t,
      data,
      provenanceItems: buildProvenanceRadios(data.provenance, t),
      locationTypeItems: buildLocationTypeRadios(data.provenanceLocationType, t),
      errors: summary.errorList.length > 0 ? summary.errorList : undefined,
      fieldErrors: summary.fieldErrors,
      isChanging,
      backLink: mode === "add" ? getBackLinkPath(mode, "provenance", isChanging) : withChangeFlag(req, LIST_PATH)
    });
  }

  return {
    GET: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), getHandler] as RequestHandler[],
    POST: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), postHandler] as RequestHandler[]
  };
}

// The update journey's provenance step: the court's references and the ones added in this journey, each with a Remove
// link, and a button to add another. Removing and adding are only staged; the changes are saved on the check page
export function createCourtProvenanceListHandlers(content: PageContent<CourtStepPageContent>) {
  const getHandler = async (req: Request, res: Response) => {
    const state = getJourneyState(req, "update");
    const redirect = getJourneyGuardRedirect("update", state, "provenance");
    if (redirect || !state) {
      return res.redirect(withLocale(redirect ?? COURT_JOURNEY_PATHS.update.start, getLocale(res)));
    }

    const existingReferences = state.locationId === undefined ? null : await getCourtReferences(state.locationId);
    if (!existingReferences) {
      return renderCourtNotFound(req, res);
    }

    renderList(req, res, state, existingReferences, getStepErrors(state.pendingErrors, "provenance"));
  };

  const postHandler = async (req: Request, res: Response) => {
    const locale = getLocale(res);
    const state = getJourneyState(req, "update");
    const redirect = getJourneyGuardRedirect("update", state, "provenance");
    if (redirect || !state) {
      return res.redirect(withLocale(redirect ?? COURT_JOURNEY_PATHS.update.start, locale));
    }

    const existingReferences = state.locationId === undefined ? null : await getCourtReferences(state.locationId);
    if (!existingReferences) {
      return renderCourtNotFound(req, res);
    }

    const action = req.body?.action;
    if (action === REMOVE_REFERENCE_ACTION || action === REMOVE_NEW_REFERENCE_ACTION) {
      const nextState = action === REMOVE_REFERENCE_ACTION ? removeExistingReference(state, existingReferences, req.body) : removeNewReference(state, req.body);
      setJourneyState(req, "update", nextState);
      // Nothing is saved yet, so the audit middleware must not record the redirect back to this page as a cancellation
      req.auditMetadata = { shouldLog: false };
      return redirectToPage(req, res, LIST_PATH);
    }

    const nextState = saveStepAnswers(state, "provenance", { removeReferenceIds: selectOwnReferenceIds(state.removeReferenceIds ?? [], existingReferences) });
    setJourneyState(req, "update", nextState);
    res.redirect(withLocale(getNextStepPath("update", nextState, "provenance", isChangingAnswer(req)), locale));
  };

  function renderList(req: Request, res: Response, state: CourtJourneyState, existingReferences: CourtExistingReference[], errors: CourtFieldError[]) {
    const t = getLocale(res) === "cy" ? content.cy : content.en;
    const isChanging = isChangingAnswer(req);
    const summary = buildErrorSummary(errors, t);

    const toRow = (reference: CourtReferenceInput, action: string, field: string, value: string) => ({
      provenanceName: getProvenanceName(reference.provenance, t),
      provenanceLocationId: reference.provenanceLocationId,
      locationTypeName: getLocationTypeName(reference.provenanceLocationType, t),
      removeHiddenText: t.provenance.removeHiddenText(getProvenanceName(reference.provenance, t), reference.provenanceLocationId),
      removeAction: action,
      removeField: field,
      removeValue: value
    });

    const references = [
      ...existingReferences
        .filter((reference) => !state.removeReferenceIds?.includes(reference.locationReferenceId))
        .map((reference) => toRow(reference, REMOVE_REFERENCE_ACTION, "locationReferenceId", reference.locationReferenceId)),
      ...(state.newReferences ?? []).map((reference, index) => toRow(reference, REMOVE_NEW_REFERENCE_ACTION, "newReferenceIndex", String(index)))
    ];

    res.render(LIST_TEMPLATE, {
      en: content.en,
      cy: content.cy,
      t,
      references,
      errors: summary.errorList.length > 0 ? summary.errorList.map(({ text }) => ({ text, href: LIST_ERROR_HREF })) : undefined,
      addAnotherHref: withChangeFlag(req, UPDATE_COURT_ADD_PROVENANCE_PATH),
      isChanging,
      backLink: getBackLinkPath("update", "provenance", isChanging)
    });
  }

  return {
    GET: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), getHandler] as RequestHandler[],
    POST: [requireRole([USER_ROLES.SYSTEM_ADMIN]), noStore(), postHandler] as RequestHandler[]
  };
}

// Only the court's own references can be removed, whatever ID is posted
function removeExistingReference(state: CourtJourneyState, existingReferences: CourtExistingReference[], body: Record<string, unknown>): CourtJourneyState {
  const removedIds = selectOwnReferenceIds([String(body.locationReferenceId ?? "").trim()], existingReferences);
  return { ...state, removeReferenceIds: [...new Set([...(state.removeReferenceIds ?? []), ...removedIds])] };
}

function removeNewReference(state: CourtJourneyState, body: Record<string, unknown>): CourtJourneyState {
  const index = Number.parseInt(String(body.newReferenceIndex ?? ""), 10);
  return { ...state, newReferences: (state.newReferences ?? []).filter((_, referenceIndex) => referenceIndex !== index) };
}
