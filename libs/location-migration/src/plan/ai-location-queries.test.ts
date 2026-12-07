import type { Prisma } from "@hmcts/postgres-prisma";
import { describe, expect, it, vi } from "vitest";
import { loadAiLocations, loadDependents, loadTaxonomy } from "./ai-location-queries.js";

vi.mock("@hmcts/postgres-prisma", () => ({ prisma: {} }));

function asClient(client: unknown): Prisma.TransactionClient {
  return client as Prisma.TransactionClient;
}

describe("ai-location-queries", () => {
  describe("loadAiLocations", () => {
    it("should load every location with its region, sub-jurisdiction and reference sets", async () => {
      // Arrange
      const findMany = vi.fn().mockResolvedValue([
        {
          locationId: 1,
          name: "Court",
          welshName: "Llys",
          email: "",
          contactNo: "0123",
          locationType: null,
          locationRegions: [{ regionId: 2 }],
          locationSubJurisdictions: [{ subJurisdictionId: 3 }, { subJurisdictionId: 4 }],
          locationReferences: [{ provenance: "SNL", provenanceLocationId: "101", provenanceLocationType: "VENUE" }]
        }
      ]);

      // Act
      const result = await loadAiLocations(asClient({ location: { findMany } }));

      // Assert
      expect(result).toEqual([
        {
          locationId: 1,
          name: "Court",
          welshName: "Llys",
          email: null,
          contactNo: "0123",
          locationType: null,
          regionIds: [2],
          subJurisdictionIds: [3, 4],
          references: [{ provenance: "SNL", provenanceLocationId: "101", provenanceLocationType: "VENUE" }]
        }
      ]);
      expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { locationId: "asc" } }));
    });
  });

  describe("loadTaxonomy", () => {
    it("should load regions and sub-jurisdictions with their jurisdiction names", async () => {
      // Arrange
      const client = {
        region: { findMany: vi.fn().mockResolvedValue([{ regionId: 1, name: "London" }]) },
        subJurisdiction: { findMany: vi.fn().mockResolvedValue([{ subJurisdictionId: 3, name: "Employment Tribunal", jurisdiction: { name: "Tribunal" } }]) }
      };

      // Act
      const result = await loadTaxonomy(asClient(client));

      // Assert
      expect(result).toEqual({
        regions: [{ id: 1, name: "London" }],
        subJurisdictions: [{ id: 3, name: "Employment Tribunal", jurisdictionName: "Tribunal" }]
      });
    });
  });

  describe("loadDependents", () => {
    it("should count artefacts, archived artefacts and location subscriptions by location ID, and collect metadata", async () => {
      // Arrange
      const client = {
        artefact: { groupBy: vi.fn().mockResolvedValue([{ locationId: "1", _count: { _all: 4 } }]) },
        artefactArchive: { groupBy: vi.fn().mockResolvedValue([{ locationId: "2", _count: { _all: 1 } }]) },
        subscription: { groupBy: vi.fn().mockResolvedValue([{ searchValue: "1", _count: { _all: 2 } }]) },
        locationMetadata: { findMany: vi.fn().mockResolvedValue([{ locationId: 1 }]) }
      };

      // Act
      const result = await loadDependents(asClient(client));

      // Assert
      expect(result).toEqual({
        artefacts: new Map([["1", 4]]),
        archivedArtefacts: new Map([["2", 1]]),
        subscriptions: new Map([["1", 2]]),
        locationMetadata: new Set([1])
      });
      expect(client.subscription.groupBy).toHaveBeenCalledWith({ by: ["searchValue"], where: { searchType: "LOCATION_ID" }, _count: { _all: true } });
    });
  });
});
