import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type CleanupCriteria, DATA_TYPES } from "../criteria/model.js";
import { countCleanupMatches, listSourceSystems, previewCleanup } from "./service.js";

vi.mock("@hmcts/postgres-prisma", () => {
  const model = () => ({ findMany: vi.fn(), count: vi.fn(), groupBy: vi.fn() });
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
      thirdPartyUser: model()
    }
  };
});

const models = prisma as unknown as Record<string, { findMany: ReturnType<typeof vi.fn>; count: ReturnType<typeof vi.fn>; groupBy: ReturnType<typeof vi.fn> }>;
const DATE = new Date("2026-01-02T10:00:00.000Z");

function criteria(overrides: Partial<CleanupCriteria> = {}): CleanupCriteria {
  return { prefix: "E2E_123_", dataTypes: [...DATA_TYPES], sourceSystems: [], ...overrides };
}

describe("preview service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const model of Object.values(models)) {
      model.findMany.mockResolvedValue([]);
      model.count.mockResolvedValue(0);
    }
  });

  describe("previewCleanup", () => {
    it("should return a count and up to 5 samples for each data type", async () => {
      // Arrange
      models.location.findMany.mockResolvedValue([{ locationId: 90001, name: "E2E_123_Court" }]);
      models.location.count.mockResolvedValue(1);
      models.artefact.count.mockResolvedValue(2);
      models.artefact.findMany.mockResolvedValue([
        { artefactId: "a-1", locationId: "90001", provenance: "MANUAL_UPLOAD", lastReceivedDate: DATE, listType: { name: "CIVIL_DAILY_CAUSE_LIST" } }
      ]);
      models.user.count.mockResolvedValue(1);
      models.user.findMany.mockResolvedValue([{ userId: "u-1", email: "E2E_123_user@example.com", userProvenance: "B2C_IDAM", createdDate: DATE }]);
      models.subscription.count.mockResolvedValue(3);
      models.listType.findMany.mockResolvedValue([{ name: "E2E_123_LIST", friendlyName: null, createdAt: DATE }]);
      models.listType.count.mockResolvedValue(1);

      // Act
      const preview = await previewCleanup(criteria());

      // Assert
      expect(preview.counts).toEqual({
        artefacts: 2,
        subscriptions: 3,
        users: 1,
        userArchives: 0,
        locations: 1,
        listTypes: 1,
        subJurisdictions: 0,
        jurisdictions: 0,
        regions: 0,
        mediaApplications: 0,
        thirdPartyUsers: 0
      });
      expect(preview.samples.artefacts).toEqual([{ id: "a-1", label: "CIVIL_DAILY_CAUSE_LIST (MANUAL_UPLOAD, location 90001)", date: DATE }]);
      expect(preview.samples.users).toEqual([{ id: "u-1", label: "E2E_123_user@example.com (B2C_IDAM)", date: DATE }]);
      expect(preview.samples.listTypes).toEqual([{ id: "E2E_123_LIST", label: "E2E_123_LIST", date: DATE }]);
      expect(models.artefact.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 5, select: expect.not.objectContaining({ payload: expect.anything() }) })
      );
      expect(preview.excludedByDateFilter).toEqual([]);
    });

    it("should label each remaining data type from its identifying columns", async () => {
      // Arrange
      models.subscription.findMany.mockResolvedValue([{ subscriptionId: "s-1", searchType: "LOCATION_ID", searchValue: "90001", dateAdded: DATE }]);
      models.subJurisdiction.findMany.mockResolvedValue([{ subJurisdictionId: 7, name: "E2E_123_Sub" }]);
      models.jurisdiction.findMany.mockResolvedValue([{ jurisdictionId: 8, name: "E2E_123_Jur" }]);
      models.region.findMany.mockResolvedValue([{ regionId: 9, name: "E2E_123_Region" }]);
      models.mediaApplication.findMany.mockResolvedValue([{ id: "m-1", name: "E2E_123_Name", email: "e2e@example.com", appliedDate: DATE }]);
      models.thirdPartyUser.findMany.mockResolvedValue([{ id: "t-1", name: "E2E-123-Third", createdAt: DATE }]);
      models.userArchive.findMany.mockResolvedValue([
        { userId: "ua-1", email: "E2E_123_gone@example.com", provenanceUserId: "E2E_123_p1", archivedDate: DATE },
        { userId: "ua-2", email: null, provenanceUserId: "E2E_123_p2", archivedDate: DATE }
      ]);

      // Act
      const { samples } = await previewCleanup(criteria());

      // Assert
      expect(samples.subscriptions).toEqual([{ id: "s-1", label: "LOCATION_ID: 90001", date: DATE }]);
      expect(samples.subJurisdictions).toEqual([{ id: "7", label: "E2E_123_Sub", date: null }]);
      expect(samples.jurisdictions).toEqual([{ id: "8", label: "E2E_123_Jur", date: null }]);
      expect(samples.regions).toEqual([{ id: "9", label: "E2E_123_Region", date: null }]);
      expect(samples.mediaApplications).toEqual([{ id: "m-1", label: "E2E_123_Name (e2e@example.com)", date: DATE }]);
      expect(samples.thirdPartyUsers).toEqual([{ id: "t-1", label: "E2E-123-Third", date: DATE }]);
      expect(samples.userArchives).toEqual([
        { id: "ua-1", label: "E2E_123_gone@example.com", date: DATE },
        { id: "ua-2", label: "E2E_123_p2", date: DATE }
      ]);
    });

    it("should report the selected data types a date range excludes and not query them", async () => {
      // Act
      const preview = await previewCleanup(criteria({ dataTypes: ["users", "locations", "regions"], createdFrom: "2026-01-01" }));

      // Assert
      expect(preview.excludedByDateFilter).toEqual(["locations", "regions"]);
      expect(models.location.count).not.toHaveBeenCalled();
      expect(models.region.count).not.toHaveBeenCalled();
      expect(models.user.count).toHaveBeenCalled();
    });

    it("should not query data types that are not selected", async () => {
      // Act
      const preview = await previewCleanup(criteria({ dataTypes: ["mediaApplications"] }));

      // Assert
      expect(models.mediaApplication.count).toHaveBeenCalledTimes(1);
      expect(models.user.count).not.toHaveBeenCalled();
      expect(models.artefact.count).not.toHaveBeenCalled();
      expect(preview.samples.users).toEqual([]);
    });
  });

  describe("countCleanupMatches", () => {
    it("should count without fetching samples", async () => {
      // Arrange
      models.thirdPartyUser.count.mockResolvedValue(4);

      // Act
      const counts = await countCleanupMatches(criteria({ dataTypes: ["thirdPartyUsers"] }));

      // Assert
      expect(counts.thirdPartyUsers).toBe(4);
      expect(models.thirdPartyUser.findMany).not.toHaveBeenCalled();
    });
  });

  describe("listSourceSystems", () => {
    it("should return the distinct artefact provenance values", async () => {
      // Arrange
      models.artefact.groupBy.mockResolvedValue([{ provenance: "MANUAL_UPLOAD" }, { provenance: "SNL" }]);

      // Act
      const result = await listSourceSystems();

      // Assert
      expect(result).toEqual(["MANUAL_UPLOAD", "SNL"]);
      expect(models.artefact.groupBy).toHaveBeenCalledWith({ by: ["provenance"], orderBy: { provenance: "asc" } });
      expect(models.artefact.findMany).not.toHaveBeenCalled();
    });
  });
});
