import type { CourtField, CourtFieldError } from "./validation.js";

export const COURT_JOURNEY_MODES = ["add", "update"] as const;

export const COURT_QUESTION_STEPS = ["details", "regions", "subJurisdictions", "provenance"] as const;

export const COURT_JOURNEY_PATHS = {
  add: {
    start: "/add-court-details",
    details: "/add-court-details",
    regions: "/add-court-regions",
    subJurisdictions: "/add-court-sub-jurisdictions",
    provenance: "/add-court-provenance",
    check: "/add-court-check",
    success: "/add-court-success"
  },
  update: {
    start: "/update-court-search",
    details: "/update-court-details",
    regions: "/update-court-regions",
    subJurisdictions: "/update-court-sub-jurisdictions",
    provenance: "/update-court-provenance",
    check: "/update-court-check",
    success: "/update-court-success"
  }
} as const;

export const REFERENCE_DATA_PATH = "/reference-data";

// In the update journey the provenance step lists the court's references, and each new one is added on this page
export const UPDATE_COURT_ADD_PROVENANCE_PATH = "/update-court-add-provenance";

export const FIELD_STEP: Record<CourtField, CourtJourneyStep> = {
  locationId: "details",
  name: "details",
  welshName: "details",
  email: "details",
  contactNo: "details",
  regionIds: "regions",
  subJurisdictionIds: "subJurisdictions",
  provenance: "provenance",
  provenanceLocationId: "provenance",
  provenanceLocationType: "provenance",
  court: "check",
  save: "check"
};

const STEP_ORDER: CourtJourneyStep[] = [...COURT_QUESTION_STEPS, "check"];

export function getJourneyGuardRedirect(mode: CourtJourneyMode, state: CourtJourneyState | undefined, step: CourtJourneyStep): string | null {
  if (!state) {
    return COURT_JOURNEY_PATHS[mode].start;
  }

  const earlierSteps = COURT_QUESTION_STEPS.slice(0, STEP_ORDER.indexOf(step));
  const firstIncomplete = earlierSteps.find((earlier) => !state.completedSteps.includes(earlier));

  return firstIncomplete ? COURT_JOURNEY_PATHS[mode][firstIncomplete] : null;
}

export function saveStepAnswers(state: CourtJourneyState, step: CourtQuestionStep, answers: Partial<CourtJourneyState>): CourtJourneyState {
  const remainingErrors = (state.pendingErrors ?? []).filter((error) => FIELD_STEP[error.field] !== step);

  return {
    ...markStepComplete(state, step),
    ...answers,
    pendingErrors: remainingErrors.length > 0 ? remainingErrors : undefined
  };
}

export function markStepComplete(state: CourtJourneyState, step: CourtQuestionStep): CourtJourneyState {
  if (state.completedSteps.includes(step)) {
    return { ...state, completedSteps: [...state.completedSteps] };
  }
  return { ...state, completedSteps: [...state.completedSteps, step] };
}

export function getNextStepPath(mode: CourtJourneyMode, state: CourtJourneyState, step: CourtQuestionStep, isChanging: boolean): string {
  if (isChanging) {
    const pendingStep = getFirstErrorStep(state.pendingErrors ?? []);
    if (pendingStep && pendingStep !== "check") {
      return buildChangeHref(mode, pendingStep);
    }
    if (isJourneyComplete(state)) {
      return COURT_JOURNEY_PATHS[mode].check;
    }
  }

  return COURT_JOURNEY_PATHS[mode][STEP_ORDER[STEP_ORDER.indexOf(step) + 1]];
}

export function getBackLinkPath(mode: CourtJourneyMode, step: CourtJourneyStep, isChanging: boolean): string {
  if (isChanging && step !== "check") {
    return COURT_JOURNEY_PATHS[mode].check;
  }

  const index = STEP_ORDER.indexOf(step);
  if (index === 0) {
    return mode === "add" ? REFERENCE_DATA_PATH : COURT_JOURNEY_PATHS.update.start;
  }
  return COURT_JOURNEY_PATHS[mode][STEP_ORDER[index - 1]];
}

export function buildChangeHref(mode: CourtJourneyMode, step: CourtQuestionStep): string {
  return `${COURT_JOURNEY_PATHS[mode][step]}?change=true`;
}

export function getFirstErrorStep(errors: CourtFieldError[]): CourtJourneyStep | null {
  const steps = errors.map((error) => FIELD_STEP[error.field]);
  return STEP_ORDER.find((step) => steps.includes(step)) ?? null;
}

export function getStepErrors(errors: CourtFieldError[] | undefined, step: CourtJourneyStep): CourtFieldError[] {
  return (errors ?? []).filter((error) => FIELD_STEP[error.field] === step);
}

export function isJourneyComplete(state: CourtJourneyState): boolean {
  return COURT_QUESTION_STEPS.every((step) => state.completedSteps.includes(step));
}

export function withLocale(path: string, locale: string): string {
  if (locale !== "cy") {
    return path;
  }
  return `${path}${path.includes("?") ? "&" : "?"}lng=cy`;
}

export type CourtJourneyMode = (typeof COURT_JOURNEY_MODES)[number];
export type CourtQuestionStep = (typeof COURT_QUESTION_STEPS)[number];
export type CourtJourneyStep = CourtQuestionStep | "check";

export interface CourtReferenceInput {
  provenance: string;
  provenanceLocationId: string;
  provenanceLocationType: string;
}

export interface CourtJourneyState {
  locationId?: number;
  locationIdInput?: string;
  originalName?: string;
  name?: string;
  welshName?: string;
  email?: string;
  contactNo?: string;
  regionIds?: number[];
  subJurisdictionIds?: number[];
  newReferences?: CourtReferenceInput[];
  removeReferenceIds?: string[];
  completedSteps: CourtQuestionStep[];
  pendingErrors?: CourtFieldError[];
}

export interface CourtSaveResult {
  mode: CourtJourneyMode;
  locationId: number;
  name: string;
  welshName: string;
  hasReference: boolean;
}
