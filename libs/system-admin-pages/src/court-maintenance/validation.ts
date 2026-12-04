import { LOCATION_REFERENCE_PROVENANCES, LOCATION_REFERENCE_TYPES } from "@hmcts/location";
import type { CourtDetailsInput, ProvenanceFormInput } from "./form-input.js";
import type { CourtJourneyMode } from "./journey.js";

export const MIN_LOCATION_ID = 1;
export const MAX_LOCATION_ID = 2147483647;
export const MAX_PROVENANCE_LOCATION_ID_LENGTH = 255;

const HTML_TAG_REGEX = /<[^<>]*>/;
const WHOLE_NUMBER_REGEX = /^\d+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateCourtDetails(input: CourtDetailsInput, mode: CourtJourneyMode): CourtFieldError[] {
  return [
    ...(mode === "add" ? validateLocationId(input.locationIdInput) : []),
    ...validateRequiredText("name", input.name, "nameRequired", "nameHtml"),
    ...validateRequiredText("welshName", input.welshName, "welshNameRequired", "welshNameHtml"),
    ...validateEmail(input.email),
    ...(HTML_TAG_REGEX.test(input.contactNo) ? [error("contactNo", "contactNoHtml")] : [])
  ];
}

export function parseLocationId(locationIdInput: string): number | null {
  if (!WHOLE_NUMBER_REGEX.test(locationIdInput)) {
    return null;
  }
  const locationId = Number(locationIdInput);
  return locationId >= MIN_LOCATION_ID && locationId <= MAX_LOCATION_ID ? locationId : null;
}

export function validateRegionSelection(ids: number[], knownIds: number[]): CourtFieldError[] {
  if (ids.length === 0) {
    return [error("regionIds", "regionsRequired")];
  }
  return ids.every((id) => knownIds.includes(id)) ? [] : [error("regionIds", "regionUnknown")];
}

export function validateSubJurisdictionSelection(ids: number[], knownIds: number[]): CourtFieldError[] {
  if (ids.length === 0) {
    return [error("subJurisdictionIds", "subJurisdictionsRequired")];
  }
  return ids.every((id) => knownIds.includes(id)) ? [] : [error("subJurisdictionIds", "subJurisdictionUnknown")];
}

export function validateProvenanceReference(input: ProvenanceFormInput): CourtFieldError[] {
  if (input.addReference === "") {
    return [error("addReference", "addReferenceRequired")];
  }
  if (input.addReference !== "yes" && input.addReference !== "no") {
    return [error("addReference", "addReferenceInvalid")];
  }
  if (input.addReference === "no") {
    return [];
  }

  return [
    ...validateProvenance(input.provenance),
    ...validateProvenanceLocationId(input.provenanceLocationId),
    ...validateLocationType(input.provenanceLocationType)
  ];
}

function validateLocationId(locationIdInput: string): CourtFieldError[] {
  if (locationIdInput === "") {
    return [error("locationId", "locationIdRequired")];
  }
  if (!WHOLE_NUMBER_REGEX.test(locationIdInput)) {
    return [error("locationId", "locationIdNotWholeNumber")];
  }
  return parseLocationId(locationIdInput) === null ? [error("locationId", "locationIdOutOfRange")] : [];
}

function validateRequiredText(field: CourtField, value: string, requiredKey: CourtErrorKey, htmlKey: CourtErrorKey): CourtFieldError[] {
  if (value === "") {
    return [error(field, requiredKey)];
  }
  return HTML_TAG_REGEX.test(value) ? [error(field, htmlKey)] : [];
}

function validateEmail(email: string): CourtFieldError[] {
  if (email === "") {
    return [];
  }
  if (HTML_TAG_REGEX.test(email)) {
    return [error("email", "emailHtml")];
  }
  return EMAIL_REGEX.test(email) ? [] : [error("email", "emailInvalid")];
}

function validateProvenance(provenance: string): CourtFieldError[] {
  if (provenance === "") {
    return [error("provenance", "provenanceRequired")];
  }
  return (LOCATION_REFERENCE_PROVENANCES as readonly string[]).includes(provenance) ? [] : [error("provenance", "provenanceInvalid")];
}

function validateProvenanceLocationId(provenanceLocationId: string): CourtFieldError[] {
  if (provenanceLocationId === "") {
    return [error("provenanceLocationId", "provenanceLocationIdRequired")];
  }
  if (HTML_TAG_REGEX.test(provenanceLocationId)) {
    return [error("provenanceLocationId", "provenanceLocationIdHtml")];
  }
  return provenanceLocationId.length > MAX_PROVENANCE_LOCATION_ID_LENGTH ? [error("provenanceLocationId", "provenanceLocationIdTooLong")] : [];
}

function validateLocationType(provenanceLocationType: string): CourtFieldError[] {
  if (provenanceLocationType === "") {
    return [error("provenanceLocationType", "provenanceLocationTypeRequired")];
  }
  return (LOCATION_REFERENCE_TYPES as readonly string[]).includes(provenanceLocationType)
    ? []
    : [error("provenanceLocationType", "provenanceLocationTypeInvalid")];
}

function error(field: CourtField, key: CourtErrorKey): CourtFieldError {
  return { field, key };
}

export type CourtField =
  | "locationId"
  | "name"
  | "welshName"
  | "email"
  | "contactNo"
  | "regionIds"
  | "subJurisdictionIds"
  | "addReference"
  | "provenance"
  | "provenanceLocationId"
  | "provenanceLocationType"
  | "court"
  | "save";

export type CourtErrorKey =
  | "locationIdRequired"
  | "locationIdNotWholeNumber"
  | "locationIdOutOfRange"
  | "locationIdInUse"
  | "nameRequired"
  | "nameHtml"
  | "nameInUse"
  | "welshNameRequired"
  | "welshNameHtml"
  | "welshNameInUse"
  | "emailHtml"
  | "emailInvalid"
  | "contactNoHtml"
  | "regionsRequired"
  | "regionUnknown"
  | "subJurisdictionsRequired"
  | "subJurisdictionUnknown"
  | "addReferenceRequired"
  | "addReferenceInvalid"
  | "provenanceRequired"
  | "provenanceInvalid"
  | "provenanceLocationIdRequired"
  | "provenanceLocationIdHtml"
  | "provenanceLocationIdTooLong"
  | "provenanceLocationTypeRequired"
  | "provenanceLocationTypeInvalid"
  | "referenceInUse"
  | "referenceAlreadyOnCourt"
  | "courtNotFound"
  | "saveFailed";

export interface CourtFieldError {
  field: CourtField;
  key: CourtErrorKey;
  params?: Record<string, string | number>;
}
