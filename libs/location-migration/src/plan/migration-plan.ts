import { createHash } from "node:crypto";
import { type LocationWrite, referenceKey } from "@hmcts/location";
import type { NormalisedOgLocation, NormalisedOgLocations } from "../og-locations/og-location-normaliser.js";
import type { DependentIndex, LocationRecord } from "./ai-location-queries.js";
import { isTestLocation, matchLocations, toNameKey } from "./location-matcher.js";
import { isBlockingIssue, type PlanIssue } from "./plan-issue.js";

const NUMERIC_LOCATION_ID = /^\d+$/;
const DEPENDENT_ACTION: Partial<Record<EntryStatus, DependentRow["action"]>> = {
  idChanged: "moved",
  removed: "deleted",
  notRemoved: "notRemoved"
};

export function buildMigrationPlan({ og, ai, dependents }: PlanInput): MigrationPlan {
  const testLocations = ai.filter((location) => isTestLocation(location.name));
  const candidates = ai.filter((location) => !isTestLocation(location.name));
  const usageOf = (locationId: number) => findUsage(dependents, locationId);
  const issues: PlanIssue[] = [...og.issues];

  if (og.locations.length === 0) {
    issues.push({ code: "og-empty" });
  }
  issues.push(...ai.filter((location) => location.locationId < 0).map((location) => ({ code: "negative-ai-id" as const, aiLocationId: location.locationId })));

  const match = matchLocations(og.locations, candidates);
  issues.push(...match.issues);

  const matchedEntries: PlanEntry[] = match.pairs.map(({ og: ogLocation, ai: aiLocation }) => {
    const changedFields = diffFields(ogLocation, aiLocation);
    return { status: matchedStatus(ogLocation, aiLocation, changedFields), og: ogLocation, ai: aiLocation, changedFields };
  });
  const addedEntries: PlanEntry[] = match.unmatchedOg.map((ogLocation) => ({ status: "added", og: ogLocation, ai: null, changedFields: [] }));
  const aiOnlyEntries: PlanEntry[] = match.unmatchedAi.map((aiLocation) => ({
    status: isInUse(usageOf(aiLocation.locationId)) ? "notRemoved" : "removed",
    og: null,
    ai: aiLocation,
    changedFields: []
  }));
  const testEntries: PlanEntry[] = testLocations.map((aiLocation) => ({ status: "skippedTest", og: null, ai: aiLocation, changedFields: [] }));

  const keptAi = [...testLocations, ...aiOnlyEntries.filter((entry) => entry.status === "notRemoved").flatMap((entry) => (entry.ai ? [entry.ai] : []))];
  issues.push(...findConflictsWithKept(og.locations, keptAi));

  const entries = [...matchedEntries, ...addedEntries, ...aiOnlyEntries, ...testEntries].sort(byFinalIdThenAiId);
  const idChanges = entries
    .filter((entry) => entry.status === "idChanged")
    .map((entry) => ({ fromId: entry.ai?.locationId as number, toId: entry.og?.locationId as number }))
    .sort((a, b) => a.fromId - b.fromId);
  const removals = entries.filter((entry) => entry.status === "removed").map((entry) => entry.ai?.locationId as number);
  const dependentRows = entries.flatMap((entry) => toDependentRow(entry, usageOf));
  const notRemoved = dependentRows
    .filter((row) => row.action === "notRemoved")
    .map(({ fromId, name, artefacts, archivedArtefacts, subscriptions }) => ({ locationId: fromId, name, artefacts, archivedArtefacts, subscriptions }));
  const writes = entries.filter((entry) => isWritten(entry.status)).map((entry) => toLocationWrite(entry.og as NormalisedOgLocation));

  const orphanIds = findOrphanIds(dependents, new Set(ai.map((location) => String(location.locationId))));
  const writtenIds = new Set(writes.map((write) => String(write.locationId)));
  issues.push(
    ...findOrphansAtWrittenIds(
      dependents,
      orphanIds.filter((locationId) => writtenIds.has(locationId))
    ),
    ...findOrphans(dependents, new Set(orphanIds.filter((locationId) => !writtenIds.has(locationId))))
  );

  return {
    entries,
    writes,
    idChanges,
    removals,
    notRemoved,
    dependents: dependentRows,
    movedRecords: sumMoved(dependentRows),
    counts: {
      added: countStatus(entries, "added"),
      changed: countStatus(entries, "changed"),
      idChanged: countStatus(entries, "idChanged"),
      removed: countStatus(entries, "removed"),
      unchanged: countStatus(entries, "unchanged"),
      notRemoved: countStatus(entries, "notRemoved"),
      skippedTest: countStatus(entries, "skippedTest"),
      ogLocations: og.locations.length,
      aiLocations: ai.length
    },
    blockingIssues: issues.filter(isBlockingIssue),
    warnings: issues.filter((issue) => !isBlockingIssue(issue)),
    planHash: hashPlan(og.locations, entries, idChanges, removals, notRemoved)
  };
}

function findUsage(dependents: DependentIndex, locationId: number): Usage {
  const key = String(locationId);
  return {
    artefacts: dependents.artefacts.get(key) ?? 0,
    archivedArtefacts: dependents.archivedArtefacts.get(key) ?? 0,
    subscriptions: dependents.subscriptions.get(key) ?? 0,
    locationMetadata: dependents.locationMetadata.has(locationId) ? 1 : 0
  };
}

// Location metadata does not keep a location: it is deleted with it
function isInUse(usage: Usage): boolean {
  return usage.artefacts > 0 || usage.archivedArtefacts > 0 || usage.subscriptions > 0;
}

function matchedStatus(og: LocationRecord, ai: LocationRecord, changedFields: ChangedField[]): EntryStatus {
  if (og.locationId !== ai.locationId) {
    return "idChanged";
  }
  return changedFields.length > 0 ? "changed" : "unchanged";
}

function diffFields(og: LocationRecord, ai: LocationRecord): ChangedField[] {
  const comparisons: [ChangedField, boolean][] = [
    ["name", og.name !== ai.name],
    ["welshName", og.welshName !== ai.welshName],
    ["locationType", (og.locationType ?? null) !== (ai.locationType ?? null)],
    ["email", blankToNull(og.email) !== blankToNull(ai.email)],
    ["contactNo", blankToNull(og.contactNo) !== blankToNull(ai.contactNo)],
    ["regions", !sameSet(og.regionIds.map(String), ai.regionIds.map(String))],
    ["subJurisdictions", !sameSet(og.subJurisdictionIds.map(String), ai.subJurisdictionIds.map(String))],
    ["references", !sameSet(og.references.map(toReferenceText), ai.references.map(toReferenceText))]
  ];
  return comparisons.filter(([, isChanged]) => isChanged).map(([field]) => field);
}

function findConflictsWithKept(ogLocations: NormalisedOgLocation[], keptAi: LocationRecord[]): PlanIssue[] {
  return ogLocations.flatMap((og) =>
    keptAi.flatMap((ai) => {
      const conflicts: PlanIssue[] = [];
      const ids = { ogLocationId: og.locationId, aiLocationId: ai.locationId };
      if (og.locationId === ai.locationId) {
        conflicts.push({ code: "target-id-in-use", ...ids });
      }
      if (toNameKey(og.name) === toNameKey(ai.name) || toNameKey(og.welshName) === toNameKey(ai.welshName)) {
        conflicts.push({ code: "name-in-use", ...ids });
      }
      const aiReferences = new Set(ai.references.map(referenceKey));
      if (og.references.some((reference) => aiReferences.has(referenceKey(reference)))) {
        conflicts.push({ code: "reference-in-use", ...ids });
      }
      return conflicts;
    })
  );
}

// Records at an ID no AI location has. If OG uses that ID they would silently belong to a different court
function findOrphanIds(dependents: DependentIndex, aiLocationIds: Set<string>): string[] {
  const locationIds = [dependents.artefacts, dependents.archivedArtefacts, dependents.subscriptions].flatMap((counts) => [...counts.keys()]);
  return [...new Set(locationIds)]
    .filter((locationId) => NUMERIC_LOCATION_ID.test(locationId) && !aiLocationIds.has(locationId))
    .sort((a, b) => Number(a) - Number(b));
}

function findOrphansAtWrittenIds(dependents: DependentIndex, locationIds: string[]): PlanIssue[] {
  return locationIds.map((locationId) => ({
    code: "orphans-at-target-id" as const,
    ogLocationId: Number(locationId),
    count: [dependents.artefacts, dependents.archivedArtefacts, dependents.subscriptions].reduce((total, counts) => total + (counts.get(locationId) ?? 0), 0)
  }));
}

function findOrphans(dependents: DependentIndex, orphanIds: Set<string>): PlanIssue[] {
  const orphanCount = (counts: Map<string, number>) =>
    [...counts].filter(([locationId]) => orphanIds.has(locationId)).reduce((total, [, count]) => total + count, 0);
  const orphans: [PlanIssue["code"], number][] = [
    ["orphan-artefacts", orphanCount(dependents.artefacts)],
    ["orphan-archived-artefacts", orphanCount(dependents.archivedArtefacts)],
    ["orphan-subscriptions", orphanCount(dependents.subscriptions)]
  ];
  return orphans.filter(([, count]) => count > 0).map(([code, count]) => ({ code, count }));
}

function toDependentRow(entry: PlanEntry, usageOf: (locationId: number) => Usage): DependentRow[] {
  const action = DEPENDENT_ACTION[entry.status];
  if (!entry.ai || !action) {
    return [];
  }
  return [
    {
      fromId: entry.ai.locationId,
      toId: entry.status === "idChanged" ? (entry.og?.locationId ?? null) : null,
      name: entry.ai.name,
      action,
      ...usageOf(entry.ai.locationId)
    }
  ];
}

function sumMoved(rows: DependentRow[]): Usage {
  return rows
    .filter((row) => row.action === "moved")
    .reduce(
      (total, row) => ({
        artefacts: total.artefacts + row.artefacts,
        archivedArtefacts: total.archivedArtefacts + row.archivedArtefacts,
        subscriptions: total.subscriptions + row.subscriptions,
        locationMetadata: total.locationMetadata + row.locationMetadata
      }),
      { artefacts: 0, archivedArtefacts: 0, subscriptions: 0, locationMetadata: 0 }
    );
}

function toLocationWrite(og: NormalisedOgLocation): LocationWrite {
  return {
    locationId: og.locationId,
    name: og.name,
    welshName: og.welshName,
    email: blankToNull(og.email),
    contactNo: blankToNull(og.contactNo),
    locationType: og.locationType,
    regionIds: og.regionIds,
    subJurisdictionIds: og.subJurisdictionIds,
    references: og.references
  };
}

function hashPlan(
  ogLocations: NormalisedOgLocation[],
  entries: PlanEntry[],
  idChanges: IdChange[],
  removals: number[],
  notRemoved: NotRemovedLocation[]
): string {
  const canonical = {
    locations: [...ogLocations]
      .sort((a, b) => a.locationId - b.locationId)
      .map((location) => {
        const write = toLocationWrite(location);
        return {
          ...write,
          regionIds: [...write.regionIds].sort((a, b) => a - b),
          subJurisdictionIds: [...write.subJurisdictionIds].sort((a, b) => a - b),
          references: write.references.map(toReferenceText).sort(compareCodeUnits)
        };
      }),
    // An AI-side edit after the dry run (an unchanged location becoming changed) must also change the hash
    entries: entries
      .map((entry) =>
        JSON.stringify([entry.status, entry.ai?.locationId ?? null, entry.og?.locationId ?? null, [...entry.changedFields].sort(compareCodeUnits)])
      )
      .sort(compareCodeUnits),
    idChanges,
    removals: [...removals].sort((a, b) => a - b),
    notRemoved: notRemoved.map((location) => location.locationId).sort((a, b) => a - b)
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

// Code-unit order, as the default sort, so the hash does not depend on the server's locale or ICU version
function compareCodeUnits(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  return a > b ? 1 : 0;
}

function isWritten(status: EntryStatus): boolean {
  return status === "added" || status === "changed" || status === "idChanged";
}

function byFinalIdThenAiId(a: PlanEntry, b: PlanEntry): number {
  const finalId = (entry: PlanEntry) => entry.og?.locationId ?? entry.ai?.locationId ?? 0;
  return finalId(a) - finalId(b) || (a.ai?.locationId ?? 0) - (b.ai?.locationId ?? 0);
}

function countStatus(entries: PlanEntry[], status: EntryStatus): number {
  return entries.filter((entry) => entry.status === status).length;
}

function toReferenceText(reference: { provenance: string; provenanceLocationId: string; provenanceLocationType: string }): string {
  return `${referenceKey(reference)}::${reference.provenanceLocationType}`;
}

function sameSet(a: string[], b: string[]): boolean {
  const setA = new Set(a);
  const setB = new Set(b);
  return setA.size === setB.size && [...setA].every((value) => setB.has(value));
}

function blankToNull(value: string | null | undefined): string | null {
  return value?.trim() ? value.trim() : null;
}

export type EntryStatus = "added" | "changed" | "idChanged" | "removed" | "notRemoved" | "unchanged" | "skippedTest";

export type ChangedField = "name" | "welshName" | "locationType" | "email" | "contactNo" | "regions" | "subJurisdictions" | "references";

export interface PlanEntry {
  status: EntryStatus;
  og: NormalisedOgLocation | null;
  ai: LocationRecord | null;
  changedFields: ChangedField[];
}

export interface Usage {
  artefacts: number;
  archivedArtefacts: number;
  subscriptions: number;
  locationMetadata: number;
}

export interface DependentRow extends Usage {
  fromId: number;
  toId: number | null;
  name: string;
  action: "moved" | "deleted" | "notRemoved";
}

export interface IdChange {
  fromId: number;
  toId: number;
}

export interface NotRemovedLocation {
  locationId: number;
  name: string;
  artefacts: number;
  archivedArtefacts: number;
  subscriptions: number;
}

export interface PlanCounts {
  added: number;
  changed: number;
  idChanged: number;
  removed: number;
  unchanged: number;
  notRemoved: number;
  skippedTest: number;
  ogLocations: number;
  aiLocations: number;
}

export interface MigrationPlan {
  entries: PlanEntry[];
  writes: LocationWrite[];
  idChanges: IdChange[];
  removals: number[];
  notRemoved: NotRemovedLocation[];
  dependents: DependentRow[];
  movedRecords: Usage;
  counts: PlanCounts;
  blockingIssues: PlanIssue[];
  warnings: PlanIssue[];
  planHash: string;
}

interface PlanInput {
  og: NormalisedOgLocations;
  ai: LocationRecord[];
  dependents: DependentIndex;
}
