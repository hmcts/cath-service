import { describe, expect, it } from "vitest";
import type { NormalisedOgLocation } from "../og-locations/og-location-normaliser.js";
import type { DependentIndex, LocationRecord } from "./ai-location-queries.js";
import { buildMigrationPlan, type MigrationPlan } from "./migration-plan.js";
import type { PlanIssue } from "./plan-issue.js";

function aiLocation(locationId: number, name: string, overrides: Partial<LocationRecord> = {}): LocationRecord {
  return {
    locationId,
    name,
    welshName: `${name} (cy)`,
    email: null,
    contactNo: null,
    locationType: "VENUE",
    regionIds: [1],
    subJurisdictionIds: [1],
    references: [{ provenance: "SNL", provenanceLocationId: `snl-${locationId}`, provenanceLocationType: "VENUE" }],
    ...overrides
  };
}

function ogLocation(locationId: number, name: string, overrides: Partial<NormalisedOgLocation> = {}): NormalisedOgLocation {
  return { ...aiLocation(locationId, name), regionNames: ["London"], subJurisdictionNames: ["Civil Court"], ...overrides };
}

function dependents(overrides: Partial<DependentIndex> = {}): DependentIndex {
  return { artefacts: new Map(), archivedArtefacts: new Map(), subscriptions: new Map(), locationMetadata: new Set(), ...overrides };
}

function plan(og: NormalisedOgLocation[], ai: LocationRecord[], index = dependents(), issues: PlanIssue[] = []): MigrationPlan {
  return buildMigrationPlan({ og: { locations: og, issues }, ai, dependents: index });
}

function statuses(result: MigrationPlan) {
  return result.entries.map((entry) => [entry.status, entry.og?.locationId ?? null, entry.ai?.locationId ?? null]);
}

// The AI state after applyMigrationPlan: every OG location as written, plus the AI locations that were kept
function afterMigration(result: MigrationPlan): LocationRecord[] {
  const kept = result.entries.filter((entry) => entry.status === "notRemoved" || entry.status === "skippedTest").map((entry) => entry.ai as LocationRecord);
  const written = result.entries.flatMap((entry) => (entry.og ? [toRecord(entry.og)] : []));
  return [...written, ...kept];
}

function toRecord({
  locationId,
  name,
  welshName,
  email,
  contactNo,
  locationType,
  regionIds,
  subJurisdictionIds,
  references
}: NormalisedOgLocation): LocationRecord {
  return { locationId, name, welshName, email, contactNo, locationType, regionIds, subJurisdictionIds, references };
}

describe("buildMigrationPlan", () => {
  it("should report a location that already matches as unchanged", () => {
    // Act
    const result = plan([ogLocation(1, "Court A")], [aiLocation(1, "Court A")]);

    // Assert
    expect(statuses(result)).toEqual([["unchanged", 1, 1]]);
    expect(result.writes).toEqual([]);
    expect(result.counts).toEqual({
      added: 0,
      changed: 0,
      idChanged: 0,
      removed: 0,
      unchanged: 1,
      notRemoved: 0,
      skippedTest: 0,
      ogLocations: 1,
      aiLocations: 1
    });
  });

  it("should list every changed field, comparing sets without regard to order and blank contact details as empty", () => {
    // Arrange
    const ai = aiLocation(1, "Court A", { email: "", regionIds: [1, 2], subJurisdictionIds: [1] });
    const og = ogLocation(1, "Court A", {
      welshName: "Newydd",
      locationType: "NATIONAL",
      email: null,
      contactNo: "0123",
      regionIds: [2, 1],
      subJurisdictionIds: [1, 4],
      references: [{ provenance: "SNL", provenanceLocationId: "snl-1", provenanceLocationType: "OWNING_HEARING_LOCATION" }]
    });

    // Act
    const result = plan([og], [ai]);

    // Assert
    expect(result.entries[0].status).toBe("changed");
    expect(result.entries[0].changedFields).toEqual(["welshName", "locationType", "contactNo", "subJurisdictions", "references"]);
    expect(result.writes).toEqual([
      {
        locationId: 1,
        name: "Court A",
        welshName: "Newydd",
        email: null,
        contactNo: "0123",
        locationType: "NATIONAL",
        regionIds: [2, 1],
        subJurisdictionIds: [1, 4],
        references: og.references
      }
    ]);
  });

  it("should change the ID of a location matched by name and count the records that move", () => {
    // Arrange
    const index = dependents({
      artefacts: new Map([["1", 3]]),
      archivedArtefacts: new Map([["1", 2]]),
      subscriptions: new Map([["1", 4]]),
      locationMetadata: new Set([1])
    });

    // Act
    const result = plan([ogLocation(300, "Oxford")], [aiLocation(1, "Oxford")], index);

    // Assert
    expect(statuses(result)).toEqual([["idChanged", 300, 1]]);
    expect(result.idChanges).toEqual([{ fromId: 1, toId: 300 }]);
    expect(result.dependents).toEqual([
      { fromId: 1, toId: 300, name: "Oxford", action: "moved", artefacts: 3, archivedArtefacts: 2, subscriptions: 4, locationMetadata: 1 }
    ]);
    expect(result.movedRecords).toEqual({ artefacts: 3, archivedArtefacts: 2, subscriptions: 4, locationMetadata: 1 });
    expect(result.writes.map((write) => write.locationId)).toEqual([300]);
  });

  it("should add an OG-only location and remove an unused AI-only one, deleting its metadata with it", () => {
    // Act
    const result = plan([ogLocation(2, "New Court")], [aiLocation(9, "Old Court")], dependents({ locationMetadata: new Set([9]) }));

    // Assert
    expect(statuses(result)).toEqual([
      ["added", 2, null],
      ["removed", null, 9]
    ]);
    expect(result.removals).toEqual([9]);
    expect(result.dependents).toEqual([
      { fromId: 9, toId: null, name: "Old Court", action: "deleted", artefacts: 0, archivedArtefacts: 0, subscriptions: 0, locationMetadata: 1 }
    ]);
    expect(result.notRemoved).toEqual([]);
  });

  it.each([
    ["an artefact", { artefacts: new Map([["9", 1]]) }, { artefacts: 1, archivedArtefacts: 0, subscriptions: 0 }],
    ["an archived artefact", { archivedArtefacts: new Map([["9", 2]]) }, { artefacts: 0, archivedArtefacts: 2, subscriptions: 0 }],
    ["a subscription", { subscriptions: new Map([["9", 3]]) }, { artefacts: 0, archivedArtefacts: 0, subscriptions: 3 }]
  ])("should not remove an AI-only location still used by %s", (_label, usage, counts) => {
    // Act
    const result = plan([ogLocation(2, "New Court")], [aiLocation(9, "Old Court")], dependents(usage));

    // Assert
    expect(statuses(result)).toContainEqual(["notRemoved", null, 9]);
    expect(result.removals).toEqual([]);
    expect(result.notRemoved).toEqual([{ locationId: 9, name: "Old Court", ...counts }]);
    expect(result.blockingIssues).toEqual([]);
  });

  it("should skip test locations: never matched, changed or removed", () => {
    // Act
    const result = plan(
      [ogLocation(1, "Court A")],
      [aiLocation(1, "Court A"), aiLocation(9001, "E2E_123_Court"), aiLocation(9002, "SMOKE_TEST_LOCATION_1"), aiLocation(9003, "uicsm9x2kab Court A")]
    );

    // Assert
    expect(statuses(result)).toEqual([
      ["unchanged", 1, 1],
      ["skippedTest", null, 9001],
      ["skippedTest", null, 9002],
      ["skippedTest", null, 9003]
    ]);
    expect(result.counts.skippedTest).toBe(3);
    expect(result.removals).toEqual([]);
    expect(result.counts.aiLocations).toBe(4);
  });

  it("should block when OG returns no locations", () => {
    // Act
    const result = plan([], [aiLocation(1, "Court A")]);

    // Assert
    expect(result.blockingIssues).toEqual([{ code: "og-empty" }]);
  });

  it("should block when an AI location has a negative ID", () => {
    // Act
    const result = plan([ogLocation(1, "Court A")], [aiLocation(1, "Court A"), aiLocation(-4, "Negative")]);

    // Assert
    expect(result.blockingIssues).toContainEqual({ code: "negative-ai-id", aiLocationId: -4 });
  });

  it("should block an OG location whose ID, name or reference is held by a kept location", () => {
    // Arrange
    const kept = aiLocation(9001, "E2E_1_Court", { references: [{ provenance: "PDDA", provenanceLocationId: "77", provenanceLocationType: "VENUE" }] });
    const og = [
      ogLocation(9001, "Clashing ID"),
      ogLocation(5, "e2e_1_court"),
      ogLocation(6, "Clashing Reference", { references: [{ provenance: "PDDA", provenanceLocationId: "77", provenanceLocationType: "VENUE" }] })
    ];

    // Act
    const result = plan(og, [kept]);

    // Assert
    expect(result.blockingIssues).toEqual([
      { code: "target-id-in-use", ogLocationId: 9001, aiLocationId: 9001 },
      { code: "name-in-use", ogLocationId: 5, aiLocationId: 9001 },
      { code: "reference-in-use", ogLocationId: 6, aiLocationId: 9001 }
    ]);
  });

  it("should separate blocking issues from warnings, including those from normalisation and matching", () => {
    // Act
    const result = plan([ogLocation(4, "New Name")], [aiLocation(4, "Old Name", { references: [] })], dependents(), [
      { code: "welsh-name-blank", ogLocationId: 4 },
      { code: "unmapped-region", ogLocationId: 4 }
    ]);

    // Assert
    expect(result.blockingIssues).toEqual([{ code: "unmapped-region", ogLocationId: 4 }]);
    expect(result.warnings).toEqual([
      { code: "welsh-name-blank", ogLocationId: 4 },
      { code: "matched-by-id-only", ogLocationId: 4, aiLocationId: 4 }
    ]);
    expect(result.entries[0].status).toBe("changed");
  });

  it("should warn about records at a location ID that no location has, ignoring NoMatch IDs", () => {
    // Act
    const result = plan(
      [ogLocation(1, "Court A")],
      [aiLocation(1, "Court A")],
      dependents({
        artefacts: new Map([
          ["1", 5],
          ["404", 2],
          ["NoMatch123", 7]
        ]),
        subscriptions: new Map([["405", 1]])
      })
    );

    // Assert
    expect(result.warnings).toEqual([
      { code: "orphan-artefacts", count: 2 },
      { code: "orphan-subscriptions", count: 1 }
    ]);
  });

  it("should block when OG adds a location at an ID that orphaned records use", () => {
    // Act
    const result = plan(
      [ogLocation(1, "Court A"), ogLocation(300, "New Court")],
      [aiLocation(1, "Court A")],
      dependents({
        artefacts: new Map([["300", 2]]),
        archivedArtefacts: new Map([["300", 1]]),
        subscriptions: new Map([
          ["300", 4],
          ["404", 1]
        ])
      })
    );

    // Assert
    expect(result.blockingIssues).toEqual([{ code: "orphans-at-target-id", ogLocationId: 300, count: 7 }]);
    expect(result.warnings).toEqual([{ code: "orphan-subscriptions", count: 1 }]);
  });

  it("should block when an ID change targets an ID that orphaned subscriptions use", () => {
    // Act
    const result = plan(
      [ogLocation(300, "Oxford", { references: aiLocation(1, "Oxford").references })],
      [aiLocation(1, "Oxford")],
      dependents({ subscriptions: new Map([["300", 1]]) })
    );

    // Assert
    expect(result.idChanges).toEqual([{ fromId: 1, toId: 300 }]);
    expect(result.blockingIssues).toEqual([{ code: "orphans-at-target-id", ogLocationId: 300, count: 1 }]);
    expect(result.warnings).toEqual([]);
  });

  it("should not block on records at an ID an AI location moves away from in a chain", () => {
    // Act
    const result = plan(
      [
        ogLocation(300, "Oxford", { references: aiLocation(1, "Oxford").references }),
        ogLocation(5, "Leeds", { references: aiLocation(300, "Leeds").references })
      ],
      [aiLocation(1, "Oxford"), aiLocation(300, "Leeds")],
      dependents({ subscriptions: new Map([["300", 3]]) })
    );

    // Assert
    expect(result.idChanges).toEqual([
      { fromId: 1, toId: 300 },
      { fromId: 300, toId: 5 }
    ]);
    expect(result.blockingIssues).toEqual([]);
  });

  it("should sort entries by final ID and then AI ID", () => {
    // Act
    const result = plan([ogLocation(5, "Five"), ogLocation(2, "Two")], [aiLocation(3, "Three"), aiLocation(1, "Five")]);

    // Assert
    expect(statuses(result)).toEqual([
      ["added", 2, null],
      ["removed", null, 3],
      ["idChanged", 5, 1]
    ]);
  });

  it("should give a different plan hash when OG changes", () => {
    // Act
    const first = plan([ogLocation(1, "Court A")], [aiLocation(1, "Court A")]);
    const second = plan([ogLocation(1, "Court A", { email: "new@example.com" })], [aiLocation(1, "Court A")]);

    // Assert
    expect(first.planHash).toMatch(/^[0-9a-f]{64}$/);
    expect(second.planHash).not.toBe(first.planHash);
  });

  it("should give a different plan hash when an AI location changes but OG does not", () => {
    // Act
    const first = plan([ogLocation(1, "Court A")], [aiLocation(1, "Court A")]);
    const second = plan([ogLocation(1, "Court A")], [aiLocation(1, "Court A", { email: "edited@example.com" })]);

    // Assert
    expect(first.entries[0].status).toBe("unchanged");
    expect(second.entries[0].status).toBe("changed");
    expect(second.planHash).not.toBe(first.planHash);
  });

  it("should make no further changes, with a stable hash, once the migration has been applied", () => {
    // Arrange
    const og = [
      ogLocation(300, "Oxford"),
      ogLocation(5, "Leeds", { welshName: "Leeds (cy)", email: "leeds@example.com" }),
      ogLocation(2, "Swapped", { welshName: "Swapped (cy)" })
    ];
    const ai = [aiLocation(1, "Oxford"), aiLocation(5, "Leeds"), aiLocation(7, "In Use"), aiLocation(8, "Unused"), aiLocation(9001, "E2E_1_Court")];
    const index = dependents({ subscriptions: new Map([["7", 1]]) });
    const first = plan(og, ai, index);

    // Act
    const second = plan(og, afterMigration(first), index);
    const third = plan(og, afterMigration(first), index);

    // Assert
    expect(first.counts).toMatchObject({ added: 1, changed: 1, idChanged: 1, removed: 1, notRemoved: 1 });
    expect(second.counts).toMatchObject({ added: 0, changed: 0, idChanged: 0, removed: 0, unchanged: 3, notRemoved: 1, skippedTest: 1 });
    expect(second.writes).toEqual([]);
    expect(second.blockingIssues).toEqual([]);
    expect(third.planHash).toBe(second.planHash);
  });
});
