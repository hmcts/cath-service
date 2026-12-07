import {
  findDisagreements,
  findDuplicateReferences,
  normaliseRegionNames,
  normaliseSubJurisdictionNames,
  parseLocationType,
  resolveReferences,
  withEmploymentTribunal
} from "@hmcts/location";
import type { LocationRecord, Taxonomy } from "../plan/ai-location-queries.js";
import { toNameKey } from "../plan/location-matcher.js";
import type { PlanIssue } from "../plan/plan-issue.js";
import type { OgLocation } from "./og-location-parser.js";

// Location type is not here: each OG CSV row takes it from its own reference, so rows for one location can differ
const AGREEING_FIELDS = ["name", "welshName", "email", "contactNo"] as const;

export function normaliseOgLocations(ogLocations: OgLocation[], taxonomy: Taxonomy): NormalisedOgLocations {
  const regionIdsByName = new Map(taxonomy.regions.map((region) => [toNameKey(region.name), region.id]));
  const subJurisdictionsByName = new Map(taxonomy.subJurisdictions.map((subJurisdiction) => [toNameKey(subJurisdiction.name), subJurisdiction]));
  const issues: PlanIssue[] = [];

  const locations = [...groupById(ogLocations)]
    .sort(([a], [b]) => a - b)
    .map(([locationId, records]) => {
      const issue = (code: PlanIssue["code"]) => issues.push({ code, ogLocationId: locationId });
      const [first] = records;

      if (findDisagreements(records.map(toAgreeingFields), [...AGREEING_FIELDS]).length > 0) {
        issue("og-rows-disagree");
      }

      const welshName = first.welshName ?? first.name;
      if (!first.welshName) {
        issue("welsh-name-blank");
      }

      const locationType = parseLocationType(first.locationType);
      if (first.locationType && !locationType) {
        issue("unknown-location-type");
      }
      if (new Set(records.map((record) => parseLocationType(record.locationType) ?? record.locationType)).size > 1) {
        issue("location-type-rows-disagree");
      }

      const regionNames = normaliseRegionNames(records.flatMap((record) => record.region));
      const regionIds = mapNames(regionNames, regionIdsByName, () => issue("unmapped-region"));

      const ogSubJurisdictionNames = normaliseSubJurisdictionNames(records.flatMap((record) => record.jurisdictionType));
      const { subJurisdictions: subJurisdictionNames, isAdded } = withEmploymentTribunal(first.name, ogSubJurisdictionNames);
      if (isAdded) {
        issue("employment-tribunal-added");
      }
      const subJurisdictions = mapNames(subJurisdictionNames, subJurisdictionsByName, () => issue("unmapped-sub-jurisdiction"));

      const ogJurisdictions = new Set(records.flatMap((record) => record.jurisdiction).map(toNameKey));
      const ogMappedSubJurisdictions = subJurisdictions.filter((subJurisdiction) =>
        ogSubJurisdictionNames.some((name) => toNameKey(name) === toNameKey(subJurisdiction.name))
      );
      if (ogJurisdictions.size > 0 && ogMappedSubJurisdictions.some((subJurisdiction) => !ogJurisdictions.has(toNameKey(subJurisdiction.jurisdictionName)))) {
        issue("jurisdiction-mismatch");
      }

      const resolved = resolveReferences(
        locationId,
        records.flatMap((record) => record.locationReferenceList)
      );
      issues.push(
        ...resolved.dropped.map(() => ({ code: "reference-dropped" as const, ogLocationId: locationId })),
        ...resolved.unknownTypes.map(() => ({ code: "unknown-provenance-type" as const, ogLocationId: locationId }))
      );
      const references = uniqueReferences(resolved.references);

      if (regionNames.length === 0) issue("no-region");
      if (subJurisdictionNames.length === 0) issue("no-sub-jurisdiction");
      if (references.length === 0) issue("no-reference");

      return {
        locationId,
        name: first.name,
        welshName,
        email: first.email,
        contactNo: first.contactNo,
        locationType,
        regionIds: unique(regionIds),
        subJurisdictionIds: unique(subJurisdictions.map((subJurisdiction) => subJurisdiction.id)),
        references,
        regionNames,
        subJurisdictionNames
      };
    });

  for (const duplicate of findDuplicateReferences(locations)) {
    issues.push(
      { code: "duplicate-reference", ogLocationId: duplicate.firstLocationId },
      { code: "duplicate-reference", ogLocationId: duplicate.secondLocationId }
    );
  }
  issues.push(...findDuplicateNames(locations, "name", "duplicate-name"), ...findDuplicateNames(locations, "welshName", "duplicate-welsh-name"));

  return { locations, issues };
}

function groupById(ogLocations: OgLocation[]): Map<number, OgLocation[]> {
  const grouped = new Map<number, OgLocation[]>();
  for (const location of ogLocations) {
    grouped.set(location.locationId, [...(grouped.get(location.locationId) ?? []), location]);
  }
  return grouped;
}

function toAgreeingFields(record: OgLocation): Record<(typeof AGREEING_FIELDS)[number], string | null> {
  return { name: record.name, welshName: record.welshName, email: record.email, contactNo: record.contactNo };
}

function mapNames<T>(names: string[], lookup: Map<string, T>, onUnmapped: () => void): T[] {
  return names.flatMap((name) => {
    const mapped = lookup.get(toNameKey(name));
    if (mapped === undefined) {
      onUnmapped();
      return [];
    }
    return [mapped];
  });
}

function uniqueReferences<T extends { provenance: string; provenanceLocationId: string }>(references: T[]): T[] {
  const seen = new Set<string>();
  return references.filter((reference) => {
    const key = `${reference.provenance}::${reference.provenanceLocationId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function findDuplicateNames(locations: NormalisedOgLocation[], field: "name" | "welshName", code: PlanIssue["code"]): PlanIssue[] {
  const idsByName = new Map<string, number[]>();
  for (const location of locations) {
    const key = toNameKey(location[field]);
    idsByName.set(key, [...(idsByName.get(key) ?? []), location.locationId]);
  }
  return [...idsByName.values()].filter((ids) => ids.length > 1).flatMap((ids) => ids.map((ogLocationId) => ({ code, ogLocationId })));
}

function unique(values: number[]): number[] {
  return [...new Set(values)];
}

export interface NormalisedOgLocation extends LocationRecord {
  regionNames: string[];
  subJurisdictionNames: string[];
}

export interface NormalisedOgLocations {
  locations: NormalisedOgLocation[];
  issues: PlanIssue[];
}
