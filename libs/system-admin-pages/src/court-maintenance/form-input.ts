import type { CourtJourneyMode } from "./journey.js";
import { parseLocationId } from "./validation.js";

export function normaliseText(value: unknown): string {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

// A non-numeric or out-of-range ID is kept as NaN so validation rejects the tampered value instead of silently dropping
// it. Region and sub-jurisdiction IDs share the int4 range of location IDs, and a larger value would overflow the query
export function toIdArray(value: unknown): number[] {
  const values = toStringArray(value);
  const ids = values.map((item) => parseLocationId(item) ?? Number.NaN);
  return [...new Set(ids)];
}

export function parseCourtDetailsForm(body: Record<string, unknown>, mode: CourtJourneyMode): CourtDetailsInput {
  return {
    locationIdInput: mode === "add" ? normaliseText(body.locationId) : "",
    name: normaliseText(body.name),
    welshName: normaliseText(body.welshName),
    email: normaliseText(body.email),
    contactNo: normaliseText(body.contactNo)
  };
}

// Answering "no" discards the reference fields, so values left in the collapsed conditional are never saved
export function parseProvenanceForm(body: Record<string, unknown>): ProvenanceFormInput {
  const addReference = normaliseText(body.addReference);

  if (addReference === "no") {
    return { addReference, provenance: "", provenanceLocationId: "", provenanceLocationType: "" };
  }

  return {
    addReference,
    provenance: normaliseText(body.provenance),
    provenanceLocationId: normaliseText(body.provenanceLocationId),
    provenanceLocationType: normaliseText(body.provenanceLocationType)
  };
}

export function parseRemoveReferenceIds(body: Record<string, unknown>): string[] {
  return [...new Set(toStringArray(body.removeReferenceIds).filter((id) => id.length > 0))];
}

export function selectOwnReferenceIds(ids: string[], ownReferences: { locationReferenceId: string }[]): string[] {
  const ownIds = new Set(ownReferences.map((reference) => reference.locationReferenceId));
  return ids.filter((id) => ownIds.has(id));
}

function toStringArray(value: unknown): string[] {
  if (value === undefined || value === null || value === "") {
    return [];
  }
  const values = Array.isArray(value) ? value : [value];
  return values.map((item) => String(item).trim());
}

export interface CourtDetailsInput {
  locationIdInput: string;
  name: string;
  welshName: string;
  email: string;
  contactNo: string;
}

export interface ProvenanceFormInput {
  addReference: string;
  provenance: string;
  provenanceLocationId: string;
  provenanceLocationType: string;
}
