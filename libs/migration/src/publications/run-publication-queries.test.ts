import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TargetArtefact } from "./mapping.js";
import { countRunPublications, findRunPublications, recordRunPublications, toRunPublication } from "./run-publication-queries.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    migrationRunPublication: { createMany: vi.fn(), count: vi.fn(), findMany: vi.fn() },
    location: { findMany: vi.fn() },
    listType: { findMany: vi.fn() }
  }
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";

function buildPublication(overrides = {}) {
  return {
    artefactId: "0b7f3c2e-1a2b-4c3d-8e9f-000000000001",
    locationId: 240,
    listTypeName: "CIVIL_DAILY_CAUSE_LIST",
    provenance: "MANUAL_UPLOAD",
    type: "LIST",
    sensitivity: "PUBLIC",
    language: "ENGLISH",
    isFlatFile: false,
    contentDate: new Date("2026-11-30T00:00:00Z"),
    displayFrom: new Date("2026-11-30T00:00:00Z"),
    displayTo: null,
    ...overrides
  };
}

describe("run-publication-queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("toRunPublication", () => {
    it("should keep the artefact's metadata, with its location ID as a number", () => {
      // Arrange
      const artefact: TargetArtefact = {
        ...buildPublication(),
        locationId: "240",
        listTypeId: 999,
        lastReceivedDate: new Date("2026-11-30T09:00:00Z"),
        supersededCount: 0,
        sourceArtefactId: null
      };

      // Act
      const publication = toRunPublication(artefact);

      // Assert
      expect(publication).toEqual(buildPublication());
    });
  });

  describe("recordRunPublications", () => {
    it("should write the run's publications, skipping any it already recorded", async () => {
      // Arrange
      const publications = [buildPublication()];

      // Act
      await recordRunPublications(RUN_ID, publications);

      // Assert
      expect(prisma.migrationRunPublication.createMany).toHaveBeenCalledWith({ data: [{ ...publications[0], runId: RUN_ID }], skipDuplicates: true });
    });

    it("should write nothing when there are no publications", async () => {
      // Act
      await recordRunPublications(RUN_ID, []);

      // Assert
      expect(prisma.migrationRunPublication.createMany).not.toHaveBeenCalled();
    });
  });

  describe("countRunPublications", () => {
    it("should count the run's publications", async () => {
      // Arrange
      vi.mocked(prisma.migrationRunPublication.count).mockResolvedValue(3);

      // Act
      const count = await countRunPublications(RUN_ID);

      // Assert
      expect(count).toBe(3);
      expect(prisma.migrationRunPublication.count).toHaveBeenCalledWith({ where: { runId: RUN_ID } });
    });
  });

  describe("findRunPublications", () => {
    it("should add the location and list type names, leaving them blank when AI CaTH no longer has them", async () => {
      // Arrange
      vi.mocked(prisma.migrationRunPublication.findMany).mockResolvedValue([
        buildPublication(),
        buildPublication({ artefactId: "a-2", locationId: 9001, listTypeName: "E2E_REMOVED_LIST" })
      ] as never);
      vi.mocked(prisma.location.findMany).mockResolvedValue([{ locationId: 240, name: "Oxford Combined Court Centre" }] as never);
      vi.mocked(prisma.listType.findMany).mockResolvedValue([{ name: "CIVIL_DAILY_CAUSE_LIST", friendlyName: "Civil Daily Cause List" }] as never);

      // Act
      const publications = await findRunPublications(RUN_ID);

      // Assert
      expect(prisma.migrationRunPublication.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { runId: RUN_ID }, orderBy: [{ locationId: "asc" }, { contentDate: "asc" }, { artefactId: "asc" }] })
      );
      expect(prisma.location.findMany).toHaveBeenCalledWith({ where: { locationId: { in: [240, 9001] } }, select: { locationId: true, name: true } });
      expect(publications.map(({ locationName, listTypeFriendlyName }) => ({ locationName, listTypeFriendlyName }))).toEqual([
        { locationName: "Oxford Combined Court Centre", listTypeFriendlyName: "Civil Daily Cause List" },
        { locationName: "", listTypeFriendlyName: "" }
      ]);
    });
  });
});
