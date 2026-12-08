import { parseLocationType } from "../location-type.js";
import { LOCATION_REFERENCE_PROVENANCES, type LocationReferenceType } from "../repository/location-reference-model.js";

const REGION_MAP: Record<string, string[]> = {
  "Nothern Ireland": ["Northern Ireland"],
  "Wales and South West": ["Wales", "South West"],
  "West Yorkshire": ["Yorkshire"]
};
const SUB_JURISDICTION_MAP: Record<string, string> = {
  "First-Tier Tribunal (Lands Registration Tribunal)": "First-Tier Tribunal (Land Registration Tribunal)",
  "Residential Property Tribunal": "First-tier Tribunal (Property Chamber) - Residential Property Division"
};
// OG gives some provenance references to more than one location, which AI CaTH's unique
// (provenance, provenance_location_id) constraint rejects. The listed location keeps the
// reference; every other location carrying it loses that reference.
const REFERENCE_OWNER: Record<string, number> = {
  "COMMON_PLATFORM::0": 9,
  "CP_CATH::B16BG00": 178,
  "CP_CATH::B10JQ00": 36
};
// OG files courts such as Manchester Employment Tribunal under Civil and Family only, so the
// AI CaTH employment tribunal list types (linked to this sub-jurisdiction) could not be
// published to them. Adding it is a deliberate deviation from OG.
export const EMPLOYMENT_TRIBUNAL_SUB_JURISDICTION = "Employment Tribunal";
const EMPLOYMENT_TRIBUNAL_NAME = /employment tribunal/i;
const INTEGER_ID = /^\d+$/;

export function normaliseRegionNames(ogNames: string[]): string[] {
  return unique(ogNames.flatMap((name) => REGION_MAP[name] ?? [name]));
}

export function normaliseSubJurisdictionNames(ogNames: string[]): string[] {
  return unique(ogNames.map((name) => SUB_JURISDICTION_MAP[name] ?? name));
}

export function withEmploymentTribunal(locationName: string, subJurisdictions: string[]): { subJurisdictions: string[]; isAdded: boolean } {
  const isAdded = EMPLOYMENT_TRIBUNAL_NAME.test(locationName) && !subJurisdictions.includes(EMPLOYMENT_TRIBUNAL_SUB_JURISDICTION);
  return { subJurisdictions: isAdded ? [...subJurisdictions, EMPLOYMENT_TRIBUNAL_SUB_JURISDICTION] : subJurisdictions, isAdded };
}

export function resolveReferences(ogLocationId: number, rawReferences: RawReference[]): ResolvedReferences {
  const resolved: ResolvedReferences = { references: [], dropped: [], unknownTypes: [] };
  for (const raw of rawReferences) {
    const provenance = raw.provenance.trim();
    const provenanceLocationId = raw.provenanceLocationId.trim();
    const owner = REFERENCE_OWNER[referenceKey({ provenance, provenanceLocationId })];

    if (!isValidProvenance(provenance) || !provenanceLocationId) {
      resolved.dropped.push({ provenance, provenanceLocationId, reason: "invalid" });
      continue;
    }
    if (owner !== undefined && owner !== ogLocationId) {
      resolved.dropped.push({ provenance, provenanceLocationId, reason: "duplicate", ownerLocationId: owner });
      continue;
    }
    const type = parseLocationType(raw.provenanceLocationType);
    if (!type) {
      resolved.unknownTypes.push(raw.provenanceLocationType.trim());
      continue;
    }
    resolved.references.push({ provenance, provenanceLocationId, provenanceLocationType: type });
  }
  return resolved;
}

export function findDuplicateReferences(locations: { locationId: number; references: ReferenceKey[] }[]): DuplicateReference[] {
  const owners = new Map<string, number>();
  const duplicates: DuplicateReference[] = [];
  for (const location of locations) {
    for (const reference of location.references) {
      const key = referenceKey(reference);
      const owner = owners.get(key);
      if (owner === undefined) {
        owners.set(key, location.locationId);
      } else {
        duplicates.push({ key, firstLocationId: owner, secondLocationId: location.locationId });
      }
    }
  }
  return duplicates;
}

export function findDisagreements<T extends Record<string, string | null | undefined>>(records: T[], fields: (keyof T)[]): Disagreement<T>[] {
  return fields.flatMap((field) => {
    const values = unique(records.map((record) => (record[field] ?? "").trim()));
    return values.length > 1 ? [{ field, values }] : [];
  });
}

export function toOgLocationId(rawId: string): number {
  const id = rawId.trim();
  if (!INTEGER_ID.test(id)) {
    throw new Error(`OG location ID "${rawId}" is not an integer`);
  }
  return Number(id);
}

export function referenceKey({ provenance, provenanceLocationId }: ReferenceKey): string {
  return `${provenance}::${provenanceLocationId}`;
}

function isValidProvenance(provenance: string): boolean {
  return (LOCATION_REFERENCE_PROVENANCES as readonly string[]).includes(provenance);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export interface RawReference {
  provenance: string;
  provenanceLocationId: string;
  provenanceLocationType: string;
}

export interface ReferenceKey {
  provenance: string;
  provenanceLocationId: string;
}

export interface ResolvedReference extends ReferenceKey {
  provenanceLocationType: LocationReferenceType;
}

export interface DroppedReference extends ReferenceKey {
  reason: "invalid" | "duplicate";
  ownerLocationId?: number;
}

export interface ResolvedReferences {
  references: ResolvedReference[];
  dropped: DroppedReference[];
  unknownTypes: string[];
}

export interface DuplicateReference {
  key: string;
  firstLocationId: number;
  secondLocationId: number;
}

export interface Disagreement<T> {
  field: keyof T;
  values: string[];
}
