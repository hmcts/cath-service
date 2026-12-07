import { LOCATION_REFERENCE_TYPES, type LocationReferenceType } from "./repository/location-reference-model.js";

export const LOCATION_TYPES = LOCATION_REFERENCE_TYPES;

// OG stores the enum name (OWNING_HEARING_LOCATION); its CSV exports use the spaced lower-case form (owning hearing location)
export function parseLocationType(value: string | null | undefined): LocationType | null {
  const normalised = (value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s_]+/g, "_");
  return LOCATION_TYPES.find((type) => type === normalised) ?? null;
}

export type LocationType = LocationReferenceType;
