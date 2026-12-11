import type { CourtDetailsInput, ProvenanceFormInput } from "./form-input.js";
import type { CourtJourneyMode, CourtJourneyState, CourtQuestionStep, CourtReferenceInput, CourtSaveResult } from "./journey.js";
import {
  createCourtRecord,
  findCourtForUpdate,
  findExistingRegionIds,
  findExistingSubJurisdictionIds,
  findHighestLocationId,
  findLocationById,
  findLocationByNameInsensitive,
  findLocationByWelshNameInsensitive,
  findLocationReference,
  updateCourtRecord
} from "./queries.js";
import { isRecordNotFoundError, mapForeignKeyConstraintError, mapUniqueConstraintError } from "./unique-constraint.js";
import type { CourtFieldError } from "./validation.js";
import { parseLocationId, validateCourtDetails, validateProvenanceReference, validateRegionSelection, validateSubJurisdictionSelection } from "./validation.js";

const COURT_NOT_FOUND: CourtFieldError = { field: "court", key: "courtNotFound" };
const UPDATE_PREFILLED_STEPS: CourtQuestionStep[] = ["details", "regions", "subJurisdictions"];

export async function getHighestLocationId(): Promise<number | null> {
  return findHighestLocationId();
}

export async function getCourtReferences(locationId: number): Promise<CourtExistingReference[] | null> {
  const court = await findCourtForUpdate(locationId);
  return court ? court.locationReferences : null;
}

export async function validateCourtDetailsStep(input: CourtDetailsInput, mode: CourtJourneyMode, courtLocationId?: number): Promise<CourtFieldError[]> {
  const errors = validateCourtDetails(input, mode);

  if (mode === "update") {
    if (courtLocationId === undefined || !(await findLocationById(courtLocationId))) {
      return [COURT_NOT_FOUND];
    }
  }

  const locationId = mode === "add" ? parseLocationId(input.locationIdInput) : courtLocationId;
  const excludeLocationId = mode === "update" ? courtLocationId : undefined;
  const failedFields = new Set(errors.map((error) => error.field));

  const [locationInUse, nameInUse, welshNameInUse] = await Promise.all([
    mode === "add" && locationId !== null && locationId !== undefined && !failedFields.has("locationId") ? findLocationById(locationId) : null,
    failedFields.has("name") ? null : findLocationByNameInsensitive(input.name, excludeLocationId),
    failedFields.has("welshName") ? null : findLocationByWelshNameInsensitive(input.welshName, excludeLocationId)
  ]);

  return [
    ...errors,
    ...(locationInUse
      ? [{ field: "locationId" as const, key: "locationIdInUse" as const, params: { locationId: locationInUse.locationId, courtName: locationInUse.name } }]
      : []),
    ...(nameInUse ? [{ field: "name" as const, key: "nameInUse" as const }] : []),
    ...(welshNameInUse ? [{ field: "welshName" as const, key: "welshNameInUse" as const }] : [])
  ];
}

export async function validateRegionsStep(regionIds: number[]): Promise<CourtFieldError[]> {
  return validateRegionSelection(regionIds, await findExistingRegionIds(regionIds.filter(Number.isFinite)));
}

export async function validateSubJurisdictionsStep(subJurisdictionIds: number[]): Promise<CourtFieldError[]> {
  return validateSubJurisdictionSelection(subJurisdictionIds, await findExistingSubJurisdictionIds(subJurisdictionIds.filter(Number.isFinite)));
}

// stagedReferences are the new references already added in this journey, which are not in the database yet
export async function validateProvenanceStep(
  input: ProvenanceFormInput,
  courtLocationId?: number,
  removeReferenceIds: string[] = [],
  stagedReferences: CourtReferenceInput[] = []
): Promise<CourtFieldError[]> {
  const errors = validateProvenanceReference(input);
  if (errors.length > 0) {
    return errors;
  }
  if (stagedReferences.some((reference) => isSameReference(reference, input))) {
    return [{ field: "provenanceLocationId", key: "referenceAlreadyAdded" }];
  }

  const existing = await findLocationReference(input.provenance, input.provenanceLocationId);
  if (!existing) {
    return [];
  }
  if (existing.locationId !== courtLocationId) {
    return [{ field: "provenanceLocationId", key: "referenceInUse", params: { courtName: existing.location.name } }];
  }
  return removeReferenceIds.includes(existing.locationReferenceId) ? [] : [{ field: "provenanceLocationId", key: "referenceAlreadyOnCourt" }];
}

export async function validateCourt(state: CourtJourneyState, mode: CourtJourneyMode): Promise<CourtFieldError[]> {
  if (mode === "update" && (state.locationId === undefined || !(await findLocationById(state.locationId)))) {
    return [COURT_NOT_FOUND];
  }

  const courtLocationId = mode === "update" ? state.locationId : undefined;
  const results = await Promise.all([
    validateCourtDetailsStep(toDetailsInput(state), mode, courtLocationId),
    validateRegionsStep(state.regionIds ?? []),
    validateSubJurisdictionsStep(state.subJurisdictionIds ?? []),
    validateNewReferences(state, mode, courtLocationId)
  ]);

  return results.flat();
}

export async function createCourt(state: CourtJourneyState): Promise<CourtSaveOutcome> {
  const errors = await validateCourt(state, "add");
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const data = toRecordData(state);
  try {
    await createCourtRecord(data);
  } catch (error) {
    return { ok: false, errors: await mapSaveError(error, state, "add") };
  }

  return { ok: true, result: toAddResult(data) };
}

export async function updateCourt(state: CourtJourneyState): Promise<CourtSaveOutcome> {
  const errors = await validateCourt(state, "update");
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const data = toRecordData(state);
  try {
    const referenceCount = await updateCourtRecord({ ...data, removeReferenceIds: state.removeReferenceIds ?? [] });
    return { ok: true, result: { mode: "update", locationId: data.locationId, name: data.name, welshName: data.welshName, hasReference: referenceCount > 0 } };
  } catch (error) {
    if (isRecordNotFoundError(error)) {
      return { ok: false, errors: [COURT_NOT_FOUND] };
    }
    return { ok: false, errors: await mapSaveError(error, state, "update") };
  }
}

export async function loadCourtForUpdate(locationId: number): Promise<CourtJourneyState | null> {
  const court = await findCourtForUpdate(locationId);
  if (!court) {
    return null;
  }

  return {
    locationId: court.locationId,
    originalName: court.name,
    name: court.name,
    welshName: court.welshName,
    email: court.email ?? "",
    contactNo: court.contactNo ?? "",
    regionIds: court.locationRegions.map((region) => region.regionId),
    subJurisdictionIds: court.locationSubJurisdictions.map((subJurisdiction) => subJurisdiction.subJurisdictionId),
    removeReferenceIds: [],
    // The provenance question is still unanswered: the court's existing references are shown on that page, not pre-filled
    completedSteps: [...UPDATE_PREFILLED_STEPS],
    pendingErrors: undefined
  };
}

function toDetailsInput(state: CourtJourneyState): CourtDetailsInput {
  return {
    locationIdInput: state.locationIdInput ?? (state.locationId === undefined ? "" : String(state.locationId)),
    name: state.name ?? "",
    welshName: state.welshName ?? "",
    email: state.email ?? "",
    contactNo: state.contactNo ?? ""
  };
}

// Every new court needs a provenance reference. Each new reference is checked against the database and against the
// ones added before it in the same journey
async function validateNewReferences(state: CourtJourneyState, mode: CourtJourneyMode, courtLocationId?: number): Promise<CourtFieldError[]> {
  const newReferences = state.newReferences ?? [];
  if (mode === "add" && newReferences.length === 0) {
    return [{ field: "provenance", key: "provenanceRequired" }];
  }

  const results = await Promise.all(
    newReferences.map((reference, index) => validateProvenanceStep(reference, courtLocationId, state.removeReferenceIds ?? [], newReferences.slice(0, index)))
  );
  return results.flat();
}

function isSameReference(first: CourtReferenceInput, second: CourtReferenceInput): boolean {
  return first.provenance === second.provenance && first.provenanceLocationId === second.provenanceLocationId;
}

function toRecordData(state: CourtJourneyState) {
  return {
    locationId: state.locationId!,
    name: state.name ?? "",
    welshName: state.welshName ?? "",
    email: state.email ?? "",
    contactNo: state.contactNo ?? "",
    regionIds: state.regionIds ?? [],
    subJurisdictionIds: state.subJurisdictionIds ?? [],
    newReferences: state.newReferences ?? []
  };
}

function toAddResult(data: ReturnType<typeof toRecordData>): CourtSaveResult {
  return { mode: "add", locationId: data.locationId, name: data.name, welshName: data.welshName, hasReference: data.newReferences.length > 0 };
}

// A unique clash in the transaction means another save won the race. Validating again finds that clash with the court
// name and ID the messages need; the bare mapped error is only used if the clash has gone again by then
async function mapSaveError(error: unknown, state: CourtJourneyState, mode: CourtJourneyMode): Promise<CourtFieldError[]> {
  const uniqueClash = mapUniqueConstraintError(error);
  if (uniqueClash) {
    const revalidationErrors = await validateCourt(state, mode);
    return revalidationErrors.length > 0 ? revalidationErrors : [uniqueClash];
  }

  const foreignKeyError = mapForeignKeyConstraintError(error);
  if (foreignKeyError) {
    return [foreignKeyError];
  }
  throw error;
}

export interface CourtExistingReference extends CourtReferenceInput {
  locationReferenceId: string;
}

export type CourtSaveOutcome = { ok: true; result: CourtSaveResult } | { ok: false; errors: CourtFieldError[] };
