import type { Prisma, PrismaClient } from "@hmcts/postgres-prisma";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { OgLocation, parseOgLocations as ParseOgLocations } from "../og-locations/og-location-parser.js";
import type { applyMigrationPlan as ApplyMigrationPlan } from "./apply-migration.js";

// Runs against a real Postgres only when this is set, e.g.
// LOCATION_MIGRATION_TEST_DATABASE_URL=postgresql://hmcts@localhost:5433/postgres yarn test
// Every test works inside one transaction that is always rolled back, so no data in that database changes.
const DATABASE_URL = process.env.LOCATION_MIGRATION_TEST_DATABASE_URL;
const ROLLBACK = "location-migration-db-test-rollback";
const TRANSACTION_OPTIONS = { timeout: 60_000, maxWait: 10_000 } as const;
const JURISDICTION = { jurisdictionId: 990001, name: "LM Test Jurisdiction", welshName: "LM Test Jurisdiction W" };
const SUB_JURISDICTION = { subJurisdictionId: 990001, name: "LM Test Sub-jurisdiction", welshName: "LM Test Sub-jurisdiction W" };
const REGION_A = { regionId: 990001, name: "LM Test Region A", welshName: "LM Test Region A W" };
const REGION_B = { regionId: 990002, name: "LM Test Region B", welshName: "LM Test Region B W" };
const LIST_TYPE_NAME = "TEST_LOCATION_MIGRATION_DB";

vi.unmock("@hmcts/postgres-prisma");

let prisma: PrismaClient;
let applyMigrationPlan: typeof ApplyMigrationPlan;
let planHashFor: (tx: Prisma.TransactionClient, ogLocations: OgLocation[]) => Promise<{ planHash: string; blockingIssues: unknown[] }>;
let parseOgLocations: typeof ParseOgLocations;

describe.skipIf(!DATABASE_URL)("applyMigrationPlan against a real database", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = DATABASE_URL;
    ({ prisma } = await import("@hmcts/postgres-prisma"));
    ({ applyMigrationPlan } = await import("./apply-migration.js"));
    const { buildMigrationPlan } = await import("../plan/migration-plan.js");
    const { normaliseOgLocations } = await import("../og-locations/og-location-normaliser.js");
    ({ parseOgLocations } = await import("../og-locations/og-location-parser.js"));
    const { loadAiLocations, loadDependents, loadTaxonomy } = await import("../plan/ai-location-queries.js");
    planHashFor = async (tx, ogLocations) =>
      buildMigrationPlan({
        og: normaliseOgLocations(ogLocations, await loadTaxonomy(tx)),
        ai: await loadAiLocations(tx),
        dependents: await loadDependents(tx)
      });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("should swap two IDs (1↔2) and exchange two names at fixed IDs, moving every dependent record exactly once", async () => {
    await inRolledBackTransaction(async (tx) => {
      // Arrange
      const fixture = await createFixture(tx);
      await createLocation(tx, { locationId: 1, name: "Swap One", reference: "lm-s1", regionId: REGION_A.regionId, cautionMessage: "Caution one" });
      await createLocation(tx, { locationId: 2, name: "Swap Two", reference: "lm-s2", regionId: REGION_B.regionId, cautionMessage: "Caution two" });
      await createLocation(tx, { locationId: 7, name: "Name X", reference: "lm-7", regionId: REGION_A.regionId });
      await createLocation(tx, { locationId: 8, name: "Name Y", reference: "lm-8", regionId: REGION_A.regionId });
      const artefactAt1 = await createArtefact(tx, fixture.listTypeId, "1");
      const artefactAt2 = await createArtefact(tx, fixture.listTypeId, "2");
      const archivedAt1 = await createArchivedArtefact(tx, "1");
      const subscriptionAt1 = await createSubscription(tx, fixture.userId, "LOCATION_ID", "1");
      const subscriptionAt2 = await createSubscription(tx, fixture.userId, "LOCATION_ID", "2");
      const caseSubscription = await createSubscription(tx, fixture.userId, "CASE_NUMBER", "1");
      const ogLocations = [
        ogLocation(1, "Swap Two", "lm-s2", REGION_B.name),
        ogLocation(2, "Swap One", "lm-s1", REGION_A.name),
        ogLocation(7, "Name Y", "lm-7", REGION_A.name),
        ogLocation(8, "Name X", "lm-8", REGION_A.name)
      ];
      const dryRun = await planHashFor(tx, ogLocations);

      // Act
      const result = await applyMigrationPlan(tx, { ogLocations, expectedPlanHash: dryRun.planHash });

      // Assert
      expect(dryRun.blockingIssues).toEqual([]);
      expect(result.kind).toBe("applied");
      expect(result.plan.idChanges).toEqual([
        { fromId: 1, toId: 2 },
        { fromId: 2, toId: 1 }
      ]);
      expect(await locations(tx)).toEqual([
        { locationId: 1, name: "Swap Two", welshName: "Swap Two W" },
        { locationId: 2, name: "Swap One", welshName: "Swap One W" },
        { locationId: 7, name: "Name Y", welshName: "Name Y W" },
        { locationId: 8, name: "Name X", welshName: "Name X W" }
      ]);
      expect(await childRows(tx)).toEqual({
        regions: [
          { locationId: 1, regionId: REGION_B.regionId },
          { locationId: 2, regionId: REGION_A.regionId },
          { locationId: 7, regionId: REGION_A.regionId },
          { locationId: 8, regionId: REGION_A.regionId }
        ],
        subJurisdictions: [1, 2, 7, 8].map((locationId) => ({ locationId, subJurisdictionId: SUB_JURISDICTION.subJurisdictionId })),
        references: [
          { locationId: 1, provenanceLocationId: "lm-s2" },
          { locationId: 2, provenanceLocationId: "lm-s1" },
          { locationId: 7, provenanceLocationId: "lm-7" },
          { locationId: 8, provenanceLocationId: "lm-8" }
        ],
        metadata: [
          { locationId: 1, cautionMessage: "Caution two" },
          { locationId: 2, cautionMessage: "Caution one" }
        ]
      });
      expect(await artefactLocation(tx, artefactAt1)).toBe("2");
      expect(await artefactLocation(tx, artefactAt2)).toBe("1");
      expect((await tx.artefactArchive.findUniqueOrThrow({ where: { artefactId: archivedAt1 } })).locationId).toBe("2");
      expect(await subscriptionValue(tx, subscriptionAt1)).toBe("2");
      expect(await subscriptionValue(tx, subscriptionAt2)).toBe("1");
      expect(await subscriptionValue(tx, caseSubscription)).toBe("1");
    });
  });

  it("should move a chain (1→300, 300→5) with metadata on both locations and remap their records", async () => {
    await inRolledBackTransaction(async (tx) => {
      // Arrange
      const fixture = await createFixture(tx);
      await createLocation(tx, { locationId: 1, name: "Chain A", reference: "lm-c1", regionId: REGION_A.regionId, cautionMessage: "Caution A" });
      await createLocation(tx, { locationId: 300, name: "Chain B", reference: "lm-c300", regionId: REGION_B.regionId, cautionMessage: "Caution B" });
      const artefactAt1 = await createArtefact(tx, fixture.listTypeId, "1");
      const artefactAt300 = await createArtefact(tx, fixture.listTypeId, "300");
      const archivedAt300 = await createArchivedArtefact(tx, "300");
      const subscriptionAt1 = await createSubscription(tx, fixture.userId, "LOCATION_ID", "1");
      const subscriptionAt300 = await createSubscription(tx, fixture.userId, "LOCATION_ID", "300");
      const ogLocations = [ogLocation(300, "Chain A", "lm-c1", REGION_A.name), ogLocation(5, "Chain B", "lm-c300", REGION_B.name)];
      const dryRun = await planHashFor(tx, ogLocations);

      // Act
      const result = await applyMigrationPlan(tx, { ogLocations, expectedPlanHash: dryRun.planHash });

      // Assert
      expect(result.kind).toBe("applied");
      expect(await locations(tx)).toEqual([
        { locationId: 5, name: "Chain B", welshName: "Chain B W" },
        { locationId: 300, name: "Chain A", welshName: "Chain A W" }
      ]);
      expect(await childRows(tx)).toEqual({
        regions: [
          { locationId: 5, regionId: REGION_B.regionId },
          { locationId: 300, regionId: REGION_A.regionId }
        ],
        subJurisdictions: [5, 300].map((locationId) => ({ locationId, subJurisdictionId: SUB_JURISDICTION.subJurisdictionId })),
        references: [
          { locationId: 5, provenanceLocationId: "lm-c300" },
          { locationId: 300, provenanceLocationId: "lm-c1" }
        ],
        metadata: [
          { locationId: 5, cautionMessage: "Caution B" },
          { locationId: 300, cautionMessage: "Caution A" }
        ]
      });
      expect(await artefactLocation(tx, artefactAt1)).toBe("300");
      expect(await artefactLocation(tx, artefactAt300)).toBe("5");
      expect((await tx.artefactArchive.findUniqueOrThrow({ where: { artefactId: archivedAt300 } })).locationId).toBe("5");
      expect(await subscriptionValue(tx, subscriptionAt1)).toBe("300");
      expect(await subscriptionValue(tx, subscriptionAt300)).toBe("5");
    });
  });

  it("should write every reference of a location given on separate OG CSV rows, keeping the one it already had", async () => {
    await inRolledBackTransaction(async (tx) => {
      // Arrange
      await createFixture(tx);
      await createLocation(tx, { locationId: 1, name: "Reference Court", reference: "lm-r1", regionId: REGION_A.regionId });
      const csv = ogCsv([
        ["1", "Reference Court", REGION_A.name, JURISDICTION.name, SUB_JURISDICTION.name, "SNL", "lm-r1", "venue", "Reference Court W"],
        ["1", "Reference Court", REGION_A.name, JURISDICTION.name, SUB_JURISDICTION.name, "CP_CATH", "lm-r2", "venue", "Reference Court W"]
      ]);
      const parsed = parseOgLocations(csv);
      const ogLocations = parsed.kind === "valid" ? parsed.locations : [];
      const dryRun = await planHashFor(tx, ogLocations);

      // Act
      const result = await applyMigrationPlan(tx, { ogLocations, expectedPlanHash: dryRun.planHash });

      // Assert
      expect(parsed.kind).toBe("valid");
      expect(dryRun.blockingIssues).toEqual([]);
      expect(result.kind).toBe("applied");
      expect(
        await tx.locationReference.findMany({
          select: { locationId: true, provenance: true, provenanceLocationId: true, provenanceLocationType: true },
          orderBy: { provenanceLocationId: "asc" }
        })
      ).toEqual([
        { locationId: 1, provenance: "SNL", provenanceLocationId: "lm-r1", provenanceLocationType: "VENUE" },
        { locationId: 1, provenance: "CP_CATH", provenanceLocationId: "lm-r2", provenanceLocationType: "VENUE" }
      ]);
    });
  });

  it("should block, changing nothing, when an ID change targets an ID that the same user's orphaned subscription uses", async () => {
    await inRolledBackTransaction(async (tx) => {
      // Arrange
      const fixture = await createFixture(tx);
      await createLocation(tx, { locationId: 1, name: "Oxford", reference: "lm-o1", regionId: REGION_A.regionId });
      const subscriptionAt1 = await createSubscription(tx, fixture.userId, "LOCATION_ID", "1");
      const orphanAt300 = await createSubscription(tx, fixture.userId, "LOCATION_ID", "300");
      const ogLocations = [ogLocation(300, "Oxford", "lm-o1", REGION_A.name)];

      // Act
      const result = await applyMigrationPlan(tx, { ogLocations, expectedPlanHash: (await planHashFor(tx, ogLocations)).planHash });

      // Assert
      expect(result.kind).toBe("blocked");
      expect(result.plan.blockingIssues).toEqual([{ code: "orphans-at-target-id", ogLocationId: 300, count: 1 }]);
      expect(await locations(tx)).toEqual([{ locationId: 1, name: "Oxford", welshName: "Oxford W" }]);
      expect(await subscriptionValue(tx, subscriptionAt1)).toBe("1");
      expect(await subscriptionValue(tx, orphanAt300)).toBe("300");
    });
  });
});

async function inRolledBackTransaction(test: (tx: Prisma.TransactionClient) => Promise<void>): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      await test(tx);
      throw new Error(ROLLBACK);
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== ROLLBACK) {
      throw error;
    }
  }
}

// Starts from no locations or dependent records, so the plan sees only this test's data. Rolled back with the test.
async function createFixture(tx: Prisma.TransactionClient): Promise<{ userId: string; listTypeId: number }> {
  await tx.subscription.deleteMany();
  await tx.artefact.deleteMany();
  await tx.artefactArchive.deleteMany();
  await tx.location.deleteMany();
  await tx.jurisdiction.create({ data: JURISDICTION });
  await tx.subJurisdiction.create({ data: { ...SUB_JURISDICTION, jurisdictionId: JURISDICTION.jurisdictionId } });
  await tx.region.createMany({ data: [REGION_A, REGION_B] });
  const listType = await tx.listType.create({ data: { name: LIST_TYPE_NAME, allowedProvenance: [] } });
  const user = await tx.user.create({
    data: { email: "location-migration-db-test@example.com", userProvenance: "B2C_IDAM", userProvenanceId: "location-migration-db-test", role: "VERIFIED" }
  });
  return { userId: user.userId, listTypeId: listType.id };
}

async function createLocation(tx: Prisma.TransactionClient, location: TestLocation): Promise<void> {
  await tx.location.create({
    data: {
      locationId: location.locationId,
      name: location.name,
      welshName: `${location.name} W`,
      locationType: "VENUE",
      locationRegions: { create: [{ regionId: location.regionId }] },
      locationSubJurisdictions: { create: [{ subJurisdictionId: SUB_JURISDICTION.subJurisdictionId }] },
      locationReferences: { create: [{ provenance: "SNL", provenanceLocationId: location.reference, provenanceLocationType: "VENUE" }] },
      ...(location.cautionMessage ? { locationMetadata: { create: { cautionMessage: location.cautionMessage } } } : {})
    }
  });
}

async function createArtefact(tx: Prisma.TransactionClient, listTypeId: number, locationId: string): Promise<string> {
  const artefact = await tx.artefact.create({
    data: {
      type: "LIST",
      locationId,
      listTypeId,
      contentDate: new Date("2026-12-03"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      isFlatFile: false,
      provenance: "MANUAL_UPLOAD"
    }
  });
  return artefact.artefactId;
}

async function createArchivedArtefact(tx: Prisma.TransactionClient, locationId: string): Promise<string> {
  const artefact = await tx.artefactArchive.create({
    data: {
      artefactId: crypto.randomUUID(),
      type: "LIST",
      locationId,
      listTypeName: LIST_TYPE_NAME,
      contentDate: new Date("2026-12-03"),
      sensitivity: "PUBLIC",
      language: "ENGLISH",
      isFlatFile: false,
      provenance: "MANUAL_UPLOAD",
      supersededCount: 0,
      lastReceivedDate: new Date("2026-12-03")
    }
  });
  return artefact.artefactId;
}

async function createSubscription(tx: Prisma.TransactionClient, userId: string, searchType: string, searchValue: string): Promise<string> {
  const subscription = await tx.subscription.create({ data: { userId, searchType, searchValue } });
  return subscription.subscriptionId;
}

function ogLocation(locationId: number, name: string, reference: string, regionName: string): OgLocation {
  return {
    locationId,
    name,
    welshName: `${name} W`,
    locationType: "VENUE",
    email: null,
    contactNo: null,
    region: [regionName],
    jurisdiction: [JURISDICTION.name],
    jurisdictionType: [SUB_JURISDICTION.name],
    locationReferenceList: [{ provenance: "SNL", provenanceLocationId: reference, provenanceLocationType: "VENUE" }]
  };
}

// The columns OG's /locations/download/csv writes, with the Welsh lists, email and contact number left blank
function ogCsv(rows: string[][]): string {
  const header = [
    "P&I ID",
    "COURT DESC",
    "REGION",
    "JURISDICTION",
    "JURISDICTION TYPE",
    "PROVENANCE",
    "PROVENANCE LOCATION ID",
    "PROVENANCE LOCATION TYPE",
    "WELSH COURT DESC",
    "WELSH REGION",
    "WELSH JURISDICTION",
    "WELSH JURISDICTION TYPE",
    "EMAIL",
    "CONTACT NO"
  ];
  return [header, ...rows.map((row) => [...row, "", "", "", "", ""])].map((cells) => `${cells.map((cell) => `"${cell}"`).join(",")}\n`).join("");
}

async function locations(tx: Prisma.TransactionClient) {
  return tx.location.findMany({ select: { locationId: true, name: true, welshName: true }, orderBy: { locationId: "asc" } });
}

async function childRows(tx: Prisma.TransactionClient) {
  return {
    regions: await tx.locationRegion.findMany({ select: { locationId: true, regionId: true }, orderBy: { locationId: "asc" } }),
    subJurisdictions: await tx.locationSubJurisdiction.findMany({ select: { locationId: true, subJurisdictionId: true }, orderBy: { locationId: "asc" } }),
    references: await tx.locationReference.findMany({ select: { locationId: true, provenanceLocationId: true }, orderBy: { locationId: "asc" } }),
    metadata: await tx.locationMetadata.findMany({ select: { locationId: true, cautionMessage: true }, orderBy: { locationId: "asc" } })
  };
}

async function artefactLocation(tx: Prisma.TransactionClient, artefactId: string): Promise<string> {
  return (await tx.artefact.findUniqueOrThrow({ where: { artefactId } })).locationId;
}

async function subscriptionValue(tx: Prisma.TransactionClient, subscriptionId: string): Promise<string> {
  return (await tx.subscription.findUniqueOrThrow({ where: { subscriptionId } })).searchValue;
}

interface TestLocation {
  locationId: number;
  name: string;
  reference: string;
  regionId: number;
  cautionMessage?: string;
}
