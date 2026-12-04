import { requireRole, USER_ROLES } from "@hmcts/auth";
import type { CourtExistingReference, CourtFieldError, CourtJourneyMode, CourtJourneyState, ProvenanceFormInput } from "@hmcts/system-admin-pages";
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
  parseRemoveReferenceIds,
  saveStepAnswers,
  selectOwnReferenceIds,
  validateProvenanceStep,
  withLocale
} from "@hmcts/system-admin-pages";
import type { Request, RequestHandler, Response } from "express";
import { getJourneyState, getLocale, isChangingAnswer, renderCourtNotFound, setJourneyState } from "./court-journey-session.js";
import type { CourtStepPageContent, PageContent } from "./details-handlers.js";

const TEMPLATE = "add-court-provenance/index";

export function createCourtProvenanceHandlers(mode: CourtJourneyMode, content: PageContent<CourtStepPageContent>) {
  const getHandler = async (req: Request, res: Response) => {
    const state = getJourneyState(req, mode);
    const redirect = getJourneyGuardRedirect(mode, state, "provenance");
    if (redirect || !state) {
      return res.redirect(withLocale(redirect ?? COURT_JOURNEY_PATHS[mode].start, getLocale(res)));
    }

    const existingReferences = await loadExistingReferences(state);
    if (!existingReferences) {
      return renderCourtNotFound(req, res);
    }

    renderPage(req, res, existingReferences, toFormData(state), state.removeReferenceIds ?? [], getStepErrors(state.pendingErrors, "provenance"));
  };

  const postHandler = async (req: Request, res: Response) => {
    const locale = getLocale(res);
    const state = getJourneyState(req, mode);
    const redirect = getJourneyGuardRedirect(mode, state, "provenance");
    if (redirect || !state) {
      return res.redirect(withLocale(redirect ?? COURT_JOURNEY_PATHS[mode].start, locale));
    }

    const existingReferences = await loadExistingReferences(state);
    if (!existingReferences) {
      return renderCourtNotFound(req, res);
    }

    const input = parseProvenanceForm(req.body ?? {});
    const removeReferenceIds = selectOwnReferenceIds(parseRemoveReferenceIds(req.body ?? {}), existingReferences);
    const errors = await validateProvenanceStep(input, mode === "update" ? state.locationId : undefined, removeReferenceIds);
    if (errors.length > 0) {
      return renderPage(req, res, existingReferences, input, removeReferenceIds, errors);
    }

    const isAddingReference = input.addReference === "yes";
    const nextState = saveStepAnswers(state, "provenance", {
      addReference: isAddingReference,
      newReference: isAddingReference
        ? { provenance: input.provenance, provenanceLocationId: input.provenanceLocationId, provenanceLocationType: input.provenanceLocationType }
        : null,
      ...(mode === "update" ? { removeReferenceIds } : {})
    });
    setJourneyState(req, mode, nextState);

    res.redirect(withLocale(getNextStepPath(mode, nextState, "provenance", isChangingAnswer(req)), locale));
  };

  async function loadExistingReferences(state: CourtJourneyState): Promise<CourtExistingReference[] | null> {
    if (mode === "add") {
      return [];
    }
    return state.locationId === undefined ? null : getCourtReferences(state.locationId);
  }

  function renderPage(
    req: Request,
    res: Response,
    existingReferences: CourtExistingReference[],
    data: ProvenanceFormInput,
    removeReferenceIds: string[],
    errors: CourtFieldError[]
  ) {
    const t = getLocale(res) === "cy" ? content.cy : content.en;
    const isChanging = isChangingAnswer(req);
    const summary = buildErrorSummary(errors, t);

    res.render(TEMPLATE, {
      en: content.en,
      cy: content.cy,
      t,
      mode,
      existingReferences: existingReferences.map((reference) => ({
        ...reference,
        provenanceName: getProvenanceName(reference.provenance, t),
        locationTypeName: getLocationTypeName(reference.provenanceLocationType, t),
        isRemoved: removeReferenceIds.includes(reference.locationReferenceId),
        removeLabel: t.provenance.removeLabel(getProvenanceName(reference.provenance, t), reference.provenanceLocationId)
      })),
      data,
      provenanceItems: buildProvenanceRadios(data.provenance, t),
      locationTypeItems: buildLocationTypeRadios(data.provenanceLocationType, t),
      errors: summary.errorList.length > 0 ? summary.errorList : undefined,
      fieldErrors: summary.fieldErrors,
      isChanging,
      backLink: getBackLinkPath(mode, "provenance", isChanging)
    });
  }

  return {
    GET: [requireRole([USER_ROLES.SYSTEM_ADMIN]), getHandler] as RequestHandler[],
    POST: [requireRole([USER_ROLES.SYSTEM_ADMIN]), postHandler] as RequestHandler[]
  };
}

function toFormData(state: CourtJourneyState): ProvenanceFormInput {
  const addReference = state.addReference === undefined ? "" : state.addReference ? "yes" : "no";
  return {
    addReference,
    provenance: state.newReference?.provenance ?? "",
    provenanceLocationId: state.newReference?.provenanceLocationId ?? "",
    provenanceLocationType: state.newReference?.provenanceLocationType ?? ""
  };
}
