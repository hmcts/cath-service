import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type CleanupCriteria, DATA_TYPES } from "../criteria/model.js";
import {
  buildArtefactWhere,
  buildJurisdictionWhere,
  buildListTypeWhere,
  buildLocationWhere,
  buildMediaApplicationWhere,
  buildRegionWhere,
  buildSubJurisdictionWhere,
  buildSubscriptionWhere,
  buildThirdPartyUserWhere,
  buildUserArchiveWhere,
  buildUserWhere
} from "./where-builders.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    location: { findMany: vi.fn() },
    user: { findMany: vi.fn() }
  }
}));

const PREFIX = "E2E_123_";
const ESCAPED = "E2E\\_123\\_";
const FROM = new Date("2026-01-01T00:00:00.000Z");
const TO = new Date("2026-01-31T23:59:59.999Z");

function criteria(overrides: Partial<CleanupCriteria> = {}): CleanupCriteria {
  return { prefix: PREFIX, dataTypes: [...DATA_TYPES], sourceSystems: [], ...overrides };
}

const DATED = { createdFrom: "2026-01-01", createdTo: "2026-01-31" };

describe("where builders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.location.findMany).mockResolvedValue([{ locationId: 90001 }] as any);
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ userId: "user-1" }] as any);
  });

  it("should escape underscores so they are not treated as LIKE wildcards", () => {
    // Act
    const where = buildLocationWhere(criteria());

    // Assert
    expect(where).toEqual({ name: { startsWith: ESCAPED } });
  });

  it("should escape percent signs and backslashes in a prefix", () => {
    // Act
    const where = buildRegionWhere(criteria({ prefix: "E2E%\\x" }));

    // Assert
    expect(where).toEqual({ name: { startsWith: "E2E\\%\\\\x" } });
  });

  describe("buildArtefactWhere", () => {
    it("should match artefacts at prefixed locations or with prefixed list types", async () => {
      // Act
      const where = await buildArtefactWhere(criteria({ dataTypes: ["artefacts"] }));

      // Assert
      expect(prisma.location.findMany).toHaveBeenCalledWith({ where: { name: { startsWith: ESCAPED } }, select: { locationId: true } });
      expect(where).toEqual({ OR: [{ OR: [{ locationId: { in: ["90001"] } }, { listType: { name: { startsWith: ESCAPED } } }] }] });
    });

    it("should filter directly matched artefacts on last received date and source system", async () => {
      // Act
      const where = await buildArtefactWhere(criteria({ dataTypes: ["artefacts", "users"], sourceSystems: ["SNL"], ...DATED }));

      // Assert
      expect(where).toEqual({
        OR: [
          {
            OR: [{ locationId: { in: ["90001"] } }, { listType: { name: { startsWith: ESCAPED } } }],
            lastReceivedDate: { gte: FROM, lte: TO },
            provenance: { in: ["SNL"] }
          }
        ]
      });
    });

    it("should include every artefact under prefixed locations and list types being deleted", async () => {
      // Act
      const where = await buildArtefactWhere(criteria({ dataTypes: ["locations", "listTypes"] }));

      // Assert
      expect(where).toEqual({
        OR: [{ locationId: { in: ["90001"] } }, { listType: { name: { startsWith: ESCAPED }, createdAt: undefined } }]
      });
    });

    it("should drop the location link when a date range excludes locations", async () => {
      // Act
      const where = await buildArtefactWhere(criteria({ dataTypes: ["locations", "listTypes"], ...DATED }));

      // Assert
      expect(where).toEqual({ OR: [{ listType: { name: { startsWith: ESCAPED }, createdAt: { gte: FROM, lte: TO } } }] });
    });

    it("should return null without querying when no linked data type is selected", async () => {
      // Act
      const where = await buildArtefactWhere(criteria({ dataTypes: ["users"] }));

      // Assert
      expect(where).toBeNull();
      expect(prisma.location.findMany).not.toHaveBeenCalled();
    });
  });

  describe("buildSubscriptionWhere", () => {
    it("should collapse every subscription match into one OR clause so none is counted twice", async () => {
      // Act
      const where = await buildSubscriptionWhere(criteria({ dataTypes: ["subscriptions"] }));

      // Assert
      expect(where).toEqual({
        OR: [
          {
            OR: [{ searchValue: { startsWith: ESCAPED } }, { userId: { in: ["user-1"] } }, { searchType: "LOCATION_ID", searchValue: { in: ["90001"] } }],
            dateAdded: undefined
          }
        ]
      });
    });

    it("should leave out empty id lists", async () => {
      // Arrange
      vi.mocked(prisma.location.findMany).mockResolvedValue([]);
      vi.mocked(prisma.user.findMany).mockResolvedValue([]);

      // Act
      const where = await buildSubscriptionWhere(criteria({ dataTypes: ["subscriptions"], ...DATED }));

      // Assert
      expect(where).toEqual({ OR: [{ OR: [{ searchValue: { startsWith: ESCAPED } }], dateAdded: { gte: FROM, lte: TO } }] });
    });

    it("should include the subscriptions of users and locations being deleted", async () => {
      // Act
      const where = await buildSubscriptionWhere(criteria({ dataTypes: ["users", "locations"] }));

      // Assert
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { OR: [{ email: { startsWith: ESCAPED } }, { userProvenanceId: { startsWith: ESCAPED } }], createdDate: undefined },
        select: { userId: true }
      });
      expect(where).toEqual({ OR: [{ userId: { in: ["user-1"] } }, { searchType: "LOCATION_ID", searchValue: { in: ["90001"] } }] });
    });

    it("should return null when neither subscriptions nor their parents are selected", async () => {
      // Act & Assert
      await expect(buildSubscriptionWhere(criteria({ dataTypes: ["regions"] }))).resolves.toBeNull();
    });
  });

  describe("date range", () => {
    it.each([
      ["users", () => buildUserWhere(criteria(DATED)), "createdDate"],
      ["archived users", () => buildUserArchiveWhere(criteria(DATED)), "archivedDate"],
      ["list types", () => buildListTypeWhere(criteria(DATED)), "createdAt"],
      ["media applications", () => buildMediaApplicationWhere(criteria(DATED)), "appliedDate"],
      ["third party users", () => buildThirdPartyUserWhere(criteria(DATED)), "createdAt"]
    ])("should filter %s on their own date column", (_name, build, column) => {
      // Act & Assert
      expect(build()).toEqual(expect.objectContaining({ [column]: { gte: FROM, lte: TO } }));
    });

    it("should only bound the start when only the from date is given", () => {
      // Act & Assert
      expect(buildUserWhere(criteria({ createdFrom: "2026-01-01" }))).toEqual(expect.objectContaining({ createdDate: { gte: FROM, lte: undefined } }));
    });

    it.each([
      ["locations", buildLocationWhere],
      ["subJurisdictions", buildSubJurisdictionWhere],
      ["jurisdictions", buildJurisdictionWhere],
      ["regions", buildRegionWhere]
    ])("should exclude %s, which have no date column, when a date range is set", (_name, build) => {
      // Act & Assert
      expect(build(criteria(DATED))).toBeNull();
    });
  });

  it("should match third party users by underscore and hyphen forms of the prefix", () => {
    // Act & Assert
    expect(buildThirdPartyUserWhere(criteria())).toEqual({
      OR: [{ name: { startsWith: ESCAPED } }, { name: { startsWith: "E2E-123-" } }],
      createdAt: undefined
    });
  });

  it("should match archived users by email or provenance user id", () => {
    // Act & Assert
    expect(buildUserArchiveWhere(criteria())).toEqual({
      OR: [{ email: { startsWith: ESCAPED } }, { provenanceUserId: { startsWith: ESCAPED } }],
      archivedDate: undefined
    });
  });

  it("should match media applications by name or email", () => {
    // Act & Assert
    expect(buildMediaApplicationWhere(criteria())).toEqual({
      OR: [{ name: { startsWith: ESCAPED } }, { email: { startsWith: ESCAPED } }],
      appliedDate: undefined
    });
  });

  describe("buildJurisdictionWhere", () => {
    it("should only match jurisdictions whose sub-jurisdictions are all being deleted", () => {
      // Act & Assert
      expect(buildJurisdictionWhere(criteria())).toEqual({
        name: { startsWith: ESCAPED },
        subJurisdictions: { every: { name: { startsWith: ESCAPED } } }
      });
    });

    it("should only match childless jurisdictions when sub-jurisdictions are not selected", () => {
      // Act & Assert
      expect(buildJurisdictionWhere(criteria({ dataTypes: ["jurisdictions"] }))).toEqual({ name: { startsWith: ESCAPED }, subJurisdictions: { none: {} } });
    });
  });

  it.each([
    ["users", buildUserWhere],
    ["userArchives", buildUserArchiveWhere],
    ["locations", buildLocationWhere],
    ["listTypes", buildListTypeWhere],
    ["subJurisdictions", buildSubJurisdictionWhere],
    ["jurisdictions", buildJurisdictionWhere],
    ["regions", buildRegionWhere],
    ["mediaApplications", buildMediaApplicationWhere],
    ["thirdPartyUsers", buildThirdPartyUserWhere]
  ])("should return null for %s when the data type is not selected", (_name, build) => {
    // Act & Assert
    expect(build(criteria({ dataTypes: ["artefacts"] }))).toBeNull();
  });
});
