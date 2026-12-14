import { deleteBlob } from "@hmcts/azure-blob";
import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type CleanupCriteria, DATA_TYPES } from "../criteria/model.js";
import { countCleanupMatches } from "../preview/service.js";
import { cleanupByPrefix, runCleanup } from "./service.js";

vi.mock("@hmcts/azure-blob", () => ({
  CONTAINER: { ARTEFACT: "artefact", FILES: "files", PUBLICATIONS: "publications" },
  deleteBlob: vi.fn()
}));

vi.mock("@hmcts/postgres-prisma", () => {
  const model = () => ({ findMany: vi.fn(), count: vi.fn(), deleteMany: vi.fn() });
  return {
    prisma: {
      artefact: model(),
      subscription: model(),
      user: model(),
      userArchive: model(),
      location: model(),
      listType: model(),
      subJurisdiction: model(),
      jurisdiction: model(),
      region: model(),
      mediaApplication: model(),
      thirdPartyUser: model(),
      locationSubJurisdiction: model(),
      listTypeSubJurisdiction: model(),
      locationRegion: model()
    }
  };
});

const models = prisma as unknown as Record<string, Record<"findMany" | "count" | "deleteMany", ReturnType<typeof vi.fn>>>;
const PREFIX = "E2E_123_";
const ESCAPED = "E2E\\_123\\_";

function criteria(overrides: Partial<CleanupCriteria> = {}): CleanupCriteria {
  return { prefix: PREFIX, dataTypes: [...DATA_TYPES], sourceSystems: [], ...overrides };
}

describe("deletion service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const model of Object.values(models)) {
      model.findMany.mockResolvedValue([]);
      model.count.mockResolvedValue(0);
      model.deleteMany.mockResolvedValue({ count: 0 });
    }
    vi.mocked(deleteBlob).mockResolvedValue(true);
  });

  describe("runCleanup", () => {
    it("should delete in dependency order and return the deleted counts", async () => {
      // Arrange
      models.artefact.findMany.mockResolvedValue([{ artefactId: "a-1", sourceArtefactId: null }]);
      models.artefact.deleteMany.mockResolvedValue({ count: 1 });
      models.subscription.deleteMany.mockResolvedValue({ count: 2 });
      models.user.deleteMany.mockResolvedValue({ count: 1 });
      models.userArchive.deleteMany.mockResolvedValue({ count: 1 });
      models.location.deleteMany.mockResolvedValue({ count: 1 });
      models.listType.deleteMany.mockResolvedValue({ count: 1 });
      models.mediaApplication.deleteMany.mockResolvedValue({ count: 1 });
      models.thirdPartyUser.deleteMany.mockResolvedValue({ count: 1 });

      // Act
      const result = await runCleanup(criteria());

      // Assert
      expect(result.deleted).toEqual({
        artefacts: 1,
        subscriptions: 2,
        users: 1,
        userArchives: 1,
        locations: 1,
        listTypes: 1,
        subJurisdictions: 0,
        jurisdictions: 0,
        regions: 0,
        mediaApplications: 1,
        thirdPartyUsers: 1
      });
      expect(result.blobFiles).toEqual({ artefact: 2, publications: 2 });
      expect(result.failures).toEqual([]);
      const order = ["artefact", "subscription", "user", "userArchive", "location", "listType", "jurisdiction", "mediaApplication", "thirdPartyUser"].map(
        (name) => models[name].deleteMany.mock.invocationCallOrder[0]
      );
      expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    it("should delete the files before the artefact rows", async () => {
      // Arrange
      models.artefact.findMany.mockResolvedValue([{ artefactId: "a-1", sourceArtefactId: null }]);

      // Act
      await runCleanup(criteria({ dataTypes: ["artefacts"] }));

      // Assert
      expect(vi.mocked(deleteBlob).mock.invocationCallOrder.at(-1)).toBeLessThan(models.artefact.deleteMany.mock.invocationCallOrder[0]);
      expect(models.artefact.deleteMany).toHaveBeenCalledWith({ where: { artefactId: { in: ["a-1"] } } });
    });

    it("should keep an artefact row whose files could not be deleted and skip the locations and list types holding it", async () => {
      // Arrange
      models.artefact.findMany.mockResolvedValue([
        { artefactId: "a-1", sourceArtefactId: null },
        { artefactId: "a-2", sourceArtefactId: null }
      ]);
      models.artefact.deleteMany.mockResolvedValue({ count: 1 });
      vi.mocked(deleteBlob).mockImplementation(async (name) => {
        if (name === "a-2") throw new Error("Storage unavailable");
        return true;
      });

      // Act
      const result = await runCleanup(criteria());

      // Assert
      expect(models.artefact.deleteMany).toHaveBeenCalledWith({ where: { artefactId: { in: ["a-1"] } } });
      expect(result.deleted.artefacts).toBe(1);
      expect(result.blobFailures).toEqual([{ artefactId: "a-2", error: "artefact/a-2: Storage unavailable" }]);
      expect(result.skippedSteps).toEqual(["locations", "listTypes"]);
      expect(models.location.deleteMany).not.toHaveBeenCalled();
      expect(models.listType.deleteMany).not.toHaveBeenCalled();
      expect(models.thirdPartyUser.deleteMany).toHaveBeenCalled();
      expect(result.failures).toEqual([]);
    });

    it("should not delete any artefact row when every artefact has a failed file", async () => {
      // Arrange
      models.artefact.findMany.mockResolvedValue([{ artefactId: "a-1", sourceArtefactId: null }]);
      vi.mocked(deleteBlob).mockRejectedValue(new Error("Storage unavailable"));

      // Act
      const result = await runCleanup(criteria({ dataTypes: ["artefacts"] }));

      // Assert
      expect(models.artefact.deleteMany).not.toHaveBeenCalled();
      expect(result.deleted.artefacts).toBe(0);
    });

    it("should carry on after a failed step and record it", async () => {
      // Arrange
      models.listType.deleteMany.mockRejectedValue(new Error("Foreign key constraint violated"));
      models.thirdPartyUser.deleteMany.mockResolvedValue({ count: 1 });

      // Act
      const result = await runCleanup(criteria());

      // Assert
      expect(result.failures).toEqual([{ step: "listTypes", error: "Foreign key constraint violated" }]);
      expect(models.region.findMany).toHaveBeenCalled();
      expect(result.deleted.thirdPartyUsers).toBe(1);
      expect(console.error).toHaveBeenCalled();
    });

    it("should skip locations and list types when the artefact step fails", async () => {
      // Arrange
      models.location.findMany.mockRejectedValue(new Error("DB error"));

      // Act
      const result = await runCleanup(criteria());

      // Assert
      expect(result.failures).toEqual([
        { step: "artefacts", error: "DB error" },
        { step: "subscriptions", error: "DB error" }
      ]);
      expect(result.skippedSteps).toEqual(["locations", "listTypes"]);
      expect(models.user.deleteMany).toHaveBeenCalled();
    });

    it("should not touch data types that are not selected", async () => {
      // Act
      await runCleanup(criteria({ dataTypes: ["mediaApplications"] }));

      // Assert
      expect(models.mediaApplication.deleteMany).toHaveBeenCalledTimes(1);
      for (const name of ["artefact", "subscription", "user", "location", "listType", "subJurisdiction", "jurisdiction", "region", "thirdPartyUser"]) {
        expect(models[name].deleteMany).not.toHaveBeenCalled();
      }
    });

    it("should remove the link rows before prefixed sub-jurisdictions and regions", async () => {
      // Arrange
      models.subJurisdiction.findMany.mockResolvedValue([{ subJurisdictionId: 80001 }]);
      models.subJurisdiction.deleteMany.mockResolvedValue({ count: 1 });
      models.region.findMany.mockResolvedValue([{ regionId: 80002 }]);
      models.region.deleteMany.mockResolvedValue({ count: 1 });
      models.jurisdiction.deleteMany.mockResolvedValue({ count: 1 });

      // Act
      const result = await runCleanup(criteria({ dataTypes: ["subJurisdictions", "jurisdictions", "regions"] }));

      // Assert
      expect(models.locationSubJurisdiction.deleteMany).toHaveBeenCalledWith({ where: { subJurisdictionId: { in: [80001] } } });
      expect(models.listTypeSubJurisdiction.deleteMany).toHaveBeenCalledWith({ where: { subJurisdictionId: { in: [80001] } } });
      expect(models.locationRegion.deleteMany).toHaveBeenCalledWith({ where: { regionId: { in: [80002] } } });
      const subJurisdictionDelete = models.subJurisdiction.deleteMany.mock.invocationCallOrder[0];
      expect(models.locationSubJurisdiction.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(subJurisdictionDelete);
      expect(subJurisdictionDelete).toBeLessThan(models.jurisdiction.deleteMany.mock.invocationCallOrder[0]);
      expect(models.locationRegion.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(models.region.deleteMany.mock.invocationCallOrder[0]);
      expect(result.deleted).toEqual(expect.objectContaining({ subJurisdictions: 1, jurisdictions: 1, regions: 1 }));
    });

    it("should skip link deletion when no sub-jurisdiction or region matches", async () => {
      // Act
      await runCleanup(criteria());

      // Assert
      expect(models.locationSubJurisdiction.deleteMany).not.toHaveBeenCalled();
      expect(models.subJurisdiction.deleteMany).not.toHaveBeenCalled();
      expect(models.locationRegion.deleteMany).not.toHaveBeenCalled();
      expect(models.region.deleteMany).not.toHaveBeenCalled();
    });

    it("should delete exactly the rows the preview counted, because both use the same where clauses", async () => {
      // Arrange
      models.location.findMany.mockResolvedValue([{ locationId: 90001 }]);
      models.user.findMany.mockResolvedValue([{ userId: "u-1" }]);
      const selected = criteria({ dataTypes: ["subscriptions", "users", "mediaApplications"], createdFrom: "2026-01-01" });

      // Act
      await countCleanupMatches(selected);
      await runCleanup(selected);

      // Assert
      for (const name of ["subscription", "user", "mediaApplication"]) {
        expect(models[name].deleteMany.mock.calls[0][0]).toEqual(models[name].count.mock.calls[0][0]);
      }
    });
  });

  describe("cleanupByPrefix", () => {
    it("should run every data type with no filters and return the test-support response shape", async () => {
      // Arrange
      models.user.deleteMany.mockResolvedValue({ count: 2 });
      models.mediaApplication.deleteMany.mockResolvedValue({ count: 1 });

      // Act
      const result = await cleanupByPrefix(PREFIX);

      // Assert
      expect(result).toEqual({
        prefix: PREFIX,
        deleted: 3,
        details: expect.objectContaining({ users: 2, mediaApplications: 1, artefacts: 0 }),
        blobFiles: { artefact: 0, publications: 0 },
        blobFailures: [],
        skippedSteps: [],
        failures: []
      });
      expect(models.user.deleteMany).toHaveBeenCalledWith({
        where: { OR: [{ email: { startsWith: ESCAPED } }, { userProvenanceId: { startsWith: ESCAPED } }], createdDate: undefined }
      });
    });

    it("should only ever select or delete rows by the prefix or by ids found through the prefix", async () => {
      // Arrange
      models.location.findMany.mockResolvedValue([{ locationId: 90001 }]);
      models.user.findMany.mockResolvedValue([{ userId: "prefixed-user" }]);
      models.artefact.findMany.mockResolvedValue([{ artefactId: "prefixed-artefact", sourceArtefactId: null }]);
      models.subJurisdiction.findMany.mockResolvedValue([{ subJurisdictionId: 80001 }]);
      models.region.findMany.mockResolvedValue([{ regionId: 80002 }]);
      const idsFoundThroughPrefix = ["90001", "prefixed-user", "prefixed-artefact", "80001", "80002"];

      // Act
      await cleanupByPrefix(PREFIX);

      // Assert
      const queries = Object.values(models).flatMap((model) =>
        (["findMany", "deleteMany"] as const).flatMap((method) => model[method].mock.calls.map(([args]) => JSON.stringify(args)))
      );
      expect(queries.length).toBeGreaterThan(0);
      for (const query of queries) {
        const isScopedToRun =
          query.includes(`"startsWith":${JSON.stringify(ESCAPED)}`) ||
          query.includes(`"startsWith":"E2E-123-"`) ||
          idsFoundThroughPrefix.some((id) => query.includes(id));
        expect(isScopedToRun, `unscoped cleanup query ${query}`).toBe(true);
      }
    });
  });
});
