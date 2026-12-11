import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findAllUsersCommunications, findCommunicationsForLocation, findCommunicationsForUser } from "./queries.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: { userCommunication: { findMany: vi.fn() } }
}));

const EXPECTED_SELECT = { message: true, welshMessage: true };
const EXPECTED_ORDER_BY = { createdAt: "asc" };

describe("user communication queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.userCommunication.findMany).mockResolvedValue([]);
  });

  describe("findAllUsersCommunications", () => {
    it("should query ALL_USERS communications ordered by creation date", async () => {
      // Arrange
      const rows = [{ message: "Maintenance tonight", welshMessage: "Cynnal a chadw heno" }];
      vi.mocked(prisma.userCommunication.findMany).mockResolvedValue(rows as never);

      // Act
      const result = await findAllUsersCommunications();

      // Assert
      expect(result).toEqual(rows);
      expect(prisma.userCommunication.findMany).toHaveBeenCalledWith({
        where: { communicationType: "ALL_USERS" },
        select: EXPECTED_SELECT,
        orderBy: EXPECTED_ORDER_BY
      });
    });
  });

  describe("findCommunicationsForUser", () => {
    it("should query role and provenance branches when both are set", async () => {
      // Act
      await findCommunicationsForUser({ role: "VERIFIED", provenance: "CRIME_IDAM" });

      // Assert
      expect(prisma.userCommunication.findMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { communicationType: "USER_ROLE", userRoles: { has: "VERIFIED" } },
            { communicationType: "USER_PROVENANCE", userProvenances: { has: "CRIME_IDAM" } }
          ]
        },
        select: EXPECTED_SELECT,
        orderBy: EXPECTED_ORDER_BY
      });
    });

    it("should build only the role branch when provenance is undefined", async () => {
      // Act
      await findCommunicationsForUser({ role: "SYSTEM_ADMIN" });

      // Assert
      expect(prisma.userCommunication.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { OR: [{ communicationType: "USER_ROLE", userRoles: { has: "SYSTEM_ADMIN" } }] }
        })
      );
    });

    it("should build only the provenance branch when role is undefined", async () => {
      // Act
      await findCommunicationsForUser({ provenance: "CFT_IDAM" });

      // Assert
      expect(prisma.userCommunication.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { OR: [{ communicationType: "USER_PROVENANCE", userProvenances: { has: "CFT_IDAM" } }] }
        })
      );
    });

    it("should return an empty list without querying when role and provenance are both undefined", async () => {
      // Act
      const result = await findCommunicationsForUser({});

      // Assert
      expect(result).toEqual([]);
      expect(prisma.userCommunication.findMany).not.toHaveBeenCalled();
    });
  });

  describe("findCommunicationsForLocation", () => {
    it("should query venue and jurisdiction branches when the location has sub-jurisdictions", async () => {
      // Act
      await findCommunicationsForLocation({ locationId: 9001, subJurisdictions: [1, 7] });

      // Assert
      expect(prisma.userCommunication.findMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { communicationType: "VENUE", locationIds: { has: 9001 } },
            { communicationType: "JURISDICTION", subJurisdictionIds: { hasSome: [1, 7] } }
          ]
        },
        select: EXPECTED_SELECT,
        orderBy: EXPECTED_ORDER_BY
      });
    });

    it("should omit the jurisdiction branch when the location has no sub-jurisdictions", async () => {
      // Act
      await findCommunicationsForLocation({ locationId: 9001, subJurisdictions: [] });

      // Assert
      expect(prisma.userCommunication.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { OR: [{ communicationType: "VENUE", locationIds: { has: 9001 } }] }
        })
      );
    });
  });
});
