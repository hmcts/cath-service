import { writeLocation } from "@hmcts/location";
import type { Prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OgLocation } from "../og-locations/og-location-parser.js";
import { applyMigrationPlan } from "./apply-migration.js";

vi.mock("@hmcts/postgres-prisma", () => ({ prisma: {} }));
vi.mock("@hmcts/location", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/location")>()),
  writeLocation: vi.fn()
}));

const calls: string[] = [];

function ogLocation(locationId: number, name: string, overrides: Partial<OgLocation> = {}): OgLocation {
  return {
    locationId,
    name,
    welshName: `${name} (cy)`,
    locationType: "VENUE",
    email: null,
    contactNo: null,
    region: ["London"],
    jurisdiction: ["Civil"],
    jurisdictionType: ["Civil Court"],
    locationReferenceList: [{ provenance: "SNL", provenanceLocationId: `snl-${name}`, provenanceLocationType: "VENUE" }],
    ...overrides
  };
}

function aiRow(locationId: number, name: string) {
  return {
    locationId,
    name,
    welshName: `${name} (cy)`,
    email: null,
    contactNo: null,
    locationType: "VENUE",
    locationRegions: [{ regionId: 1 }],
    locationSubJurisdictions: [{ subJurisdictionId: 1 }],
    locationReferences: [{ provenance: "SNL", provenanceLocationId: `snl-${name}`, provenanceLocationType: "VENUE" }]
  };
}

function record(name: string) {
  return vi.fn(async (...args: unknown[]) => {
    calls.push(`${name} ${JSON.stringify(args[0])}`);
    return { count: 0 };
  });
}

function createTx(
  aiRows: ReturnType<typeof aiRow>[],
  usage: { artefacts?: { locationId: string; _count: { _all: number } }[]; subscriptions?: { searchValue: string; _count: { _all: number } }[] } = {}
) {
  return {
    $executeRaw: vi.fn(async (strings: TemplateStringsArray) => {
      calls.push(`raw ${strings.join("?")}`);
      return 0;
    }),
    region: { findMany: vi.fn().mockResolvedValue([{ regionId: 1, name: "London" }]) },
    subJurisdiction: { findMany: vi.fn().mockResolvedValue([{ subJurisdictionId: 1, name: "Civil Court", jurisdiction: { name: "Civil" } }]) },
    location: { findMany: vi.fn().mockResolvedValue(aiRows), deleteMany: record("location.deleteMany"), update: record("location.update") },
    artefact: { groupBy: vi.fn().mockResolvedValue(usage.artefacts ?? []), updateMany: record("artefact.updateMany") },
    artefactArchive: { groupBy: vi.fn().mockResolvedValue([]), updateMany: record("artefactArchive.updateMany") },
    subscription: { groupBy: vi.fn().mockResolvedValue(usage.subscriptions ?? []), updateMany: record("subscription.updateMany") },
    locationMetadata: { findMany: vi.fn().mockResolvedValue([]) },
    locationReference: { deleteMany: record("locationReference.deleteMany") }
  };
}

async function hashFor(ogLocations: OgLocation[], aiRows: ReturnType<typeof aiRow>[]): Promise<string> {
  const result = await applyMigrationPlan(createTx(aiRows) as unknown as Prisma.TransactionClient, { ogLocations, expectedPlanHash: "" });
  calls.length = 0;
  return result.plan.planHash;
}

async function apply(ogLocations: OgLocation[], aiRows: ReturnType<typeof aiRow>[]) {
  const expectedPlanHash = await hashFor(ogLocations, aiRows);
  vi.mocked(writeLocation).mockImplementation(async (_tx, write) => {
    calls.push(`writeLocation ${write.locationId}`);
  });
  return applyMigrationPlan(createTx(aiRows) as unknown as Prisma.TransactionClient, { ogLocations, expectedPlanHash });
}

describe("applyMigrationPlan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calls.length = 0;
  });

  it("should lock, delete removable locations, park names, move IDs and records, then write the OG locations in that order", async () => {
    // Act
    const result = await apply([ogLocation(300, "Oxford"), ogLocation(2, "New")], [aiRow(1, "Oxford"), aiRow(8, "Unused")]);

    // Assert
    expect(result.kind).toBe("applied");
    expect(calls).toEqual([
      "raw LOCK TABLE location, artefact, artefact_archive, subscription IN SHARE ROW EXCLUSIVE MODE",
      'location.deleteMany {"where":{"locationId":{"in":[8]}}}',
      'location.update {"where":{"locationId":1},"data":{"name":"__location_migration_1","welshName":"__location_migration_w_1"}}',
      'location.update {"where":{"locationId":1},"data":{"locationId":-1}}',
      'location.update {"where":{"locationId":-1},"data":{"locationId":300}}',
      'artefact.updateMany {"where":{"locationId":"1"},"data":{"locationId":"__location_migration_1"}}',
      'artefactArchive.updateMany {"where":{"locationId":"1"},"data":{"locationId":"__location_migration_1"}}',
      'subscription.updateMany {"where":{"searchType":"LOCATION_ID","searchValue":"1"},"data":{"searchValue":"__location_migration_1"}}',
      'artefact.updateMany {"where":{"locationId":"__location_migration_1"},"data":{"locationId":"300"}}',
      'artefactArchive.updateMany {"where":{"locationId":"__location_migration_1"},"data":{"locationId":"300"}}',
      'subscription.updateMany {"where":{"searchType":"LOCATION_ID","searchValue":"__location_migration_1"},"data":{"searchValue":"300"}}',
      'locationReference.deleteMany {"where":{"locationId":{"in":[2,300]}}}',
      "writeLocation 2",
      "writeLocation 300"
    ]);
  });

  it("should move a chain of IDs (1→300, 300→5) through temporary values so nothing moves twice", async () => {
    // Act
    const result = await apply([ogLocation(300, "A"), ogLocation(5, "B")], [aiRow(1, "A"), aiRow(300, "B")]);

    // Assert
    expect(result.plan.idChanges).toEqual([
      { fromId: 1, toId: 300 },
      { fromId: 300, toId: 5 }
    ]);
    expect(calls.filter((call) => call.includes('"data":{"locationId":-') || call.includes('"where":{"locationId":-'))).toEqual([
      'location.update {"where":{"locationId":1},"data":{"locationId":-1}}',
      'location.update {"where":{"locationId":300},"data":{"locationId":-300}}',
      'location.update {"where":{"locationId":-1},"data":{"locationId":300}}',
      'location.update {"where":{"locationId":-300},"data":{"locationId":5}}'
    ]);
    expect(calls.filter((call) => call.startsWith("artefact.updateMany"))).toEqual([
      'artefact.updateMany {"where":{"locationId":"1"},"data":{"locationId":"__location_migration_1"}}',
      'artefact.updateMany {"where":{"locationId":"300"},"data":{"locationId":"__location_migration_300"}}',
      'artefact.updateMany {"where":{"locationId":"__location_migration_1"},"data":{"locationId":"300"}}',
      'artefact.updateMany {"where":{"locationId":"__location_migration_300"},"data":{"locationId":"5"}}'
    ]);
  });

  it("should swap two IDs (1↔2) and only ever touch location subscriptions and numeric location IDs", async () => {
    // Act
    const result = await apply([ogLocation(2, "A"), ogLocation(1, "B")], [aiRow(1, "A"), aiRow(2, "B")]);

    // Assert
    expect(result.plan.idChanges).toEqual([
      { fromId: 1, toId: 2 },
      { fromId: 2, toId: 1 }
    ]);
    const subscriptionCalls = calls.filter((call) => call.startsWith("subscription.updateMany"));
    expect(subscriptionCalls).toHaveLength(4);
    expect(subscriptionCalls.every((call) => call.includes('"searchType":"LOCATION_ID"'))).toBe(true);
    expect(calls.some((call) => call.includes("NoMatch"))).toBe(false);
    expect(calls.filter((call) => call.startsWith("artefactArchive.updateMany")).at(-1)).toBe(
      'artefactArchive.updateMany {"where":{"locationId":"__location_migration_2"},"data":{"locationId":"1"}}'
    );
  });

  it("should never delete a location that is still in use", async () => {
    // Arrange
    const aiRows = [aiRow(1, "Court"), aiRow(7, "In Use")];
    const ogLocations = [ogLocation(1, "Court")];
    const tx = createTx(aiRows, { artefacts: [{ locationId: "7", _count: { _all: 1 } }] });
    const dryRun = await applyMigrationPlan(tx as unknown as Prisma.TransactionClient, { ogLocations, expectedPlanHash: "" });
    calls.length = 0;

    // Act
    const result = await applyMigrationPlan(tx as unknown as Prisma.TransactionClient, { ogLocations, expectedPlanHash: dryRun.plan.planHash });

    // Assert
    expect(result.kind).toBe("applied");
    expect(result.plan.notRemoved.map((location) => location.locationId)).toEqual([7]);
    expect(tx.location.deleteMany).not.toHaveBeenCalled();
  });

  it("should stop with plan-changed and write nothing when the plan differs from the confirmed dry run", async () => {
    // Arrange
    const tx = createTx([aiRow(1, "Oxford")]);

    // Act
    const result = await applyMigrationPlan(tx as unknown as Prisma.TransactionClient, { ogLocations: [ogLocation(300, "Oxford")], expectedPlanHash: "stale" });

    // Assert
    expect(result.kind).toBe("plan-changed");
    expect(calls).toEqual(["raw LOCK TABLE location, artefact, artefact_archive, subscription IN SHARE ROW EXCLUSIVE MODE"]);
    expect(writeLocation).not.toHaveBeenCalled();
  });

  it("should stop with blocked and write nothing when the rebuilt plan has blocking issues", async () => {
    // Arrange
    const ogLocations = [ogLocation(1, "Court", { region: ["Atlantis"] })];
    const expectedPlanHash = await hashFor(ogLocations, [aiRow(1, "Court")]);

    // Act
    const result = await applyMigrationPlan(createTx([aiRow(1, "Court")]) as unknown as Prisma.TransactionClient, { ogLocations, expectedPlanHash });

    // Assert
    expect(result.kind).toBe("blocked");
    expect(calls).toHaveLength(1);
    expect(writeLocation).not.toHaveBeenCalled();
  });

  it("should stop with blocked before moving anything when an ID change targets an ID with orphaned subscriptions", async () => {
    // Arrange
    const ogLocations = [ogLocation(300, "Oxford")];
    const tx = createTx([aiRow(1, "Oxford")], { subscriptions: [{ searchValue: "300", _count: { _all: 1 } }] });

    // Act
    const result = await applyMigrationPlan(tx as unknown as Prisma.TransactionClient, { ogLocations, expectedPlanHash: "" });

    // Assert
    expect(result.kind).toBe("blocked");
    expect(result.plan.blockingIssues).toEqual([{ code: "orphans-at-target-id", ogLocationId: 300, count: 1 }]);
    expect(tx.location.update).not.toHaveBeenCalled();
    expect(tx.subscription.updateMany).not.toHaveBeenCalled();
  });

  it("should let an error thrown inside the transaction propagate so it is rolled back", async () => {
    // Arrange
    const ogLocations = [ogLocation(2, "New")];
    const expectedPlanHash = await hashFor(ogLocations, []);
    vi.mocked(writeLocation).mockRejectedValue(new Error("unique constraint"));

    // Act
    const result = applyMigrationPlan(createTx([]) as unknown as Prisma.TransactionClient, { ogLocations, expectedPlanHash });

    // Assert
    await expect(result).rejects.toThrow("unique constraint");
  });
});
