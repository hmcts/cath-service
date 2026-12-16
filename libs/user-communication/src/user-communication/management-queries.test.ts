import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createCommunication,
  deleteCommunication,
  deleteCommunicationsUpdatedBefore,
  findAllCommunications,
  findCommunicationById,
  updateCommunication
} from "./management-queries.js";
import type { UserCommunicationInput } from "./model.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    userCommunication: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn()
    }
  }
}));

const ID = "0b8f7e9c-1a2b-4c3d-8e9f-0a1b2c3d4e5f";

const EXPECTED_SELECT = {
  id: true,
  communicationType: true,
  message: true,
  welshMessage: true,
  userRoles: true,
  userProvenances: true,
  locationIds: true,
  subJurisdictionIds: true,
  createdAt: true,
  updatedAt: true
};

const INPUT: UserCommunicationInput = {
  communicationType: "VENUE",
  message: "Court closed",
  welshMessage: null,
  userRoles: [],
  userProvenances: [],
  locationIds: [12],
  subJurisdictionIds: []
};

const RECORD_NOT_FOUND = Object.assign(new Error("Record not found"), { code: "P2025" });

describe("user communication management queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("findAllCommunications", () => {
    it("should select every column ordered by creation date", async () => {
      // Arrange
      const rows = [{ id: ID, ...INPUT, createdAt: new Date(), updatedAt: new Date() }];
      vi.mocked(prisma.userCommunication.findMany).mockResolvedValue(rows as never);

      // Act
      const result = await findAllCommunications();

      // Assert
      expect(result).toEqual(rows);
      expect(prisma.userCommunication.findMany).toHaveBeenCalledWith({ select: EXPECTED_SELECT, orderBy: { createdAt: "asc" } });
    });
  });

  describe("findCommunicationById", () => {
    it("should find a single row by id", async () => {
      // Arrange
      vi.mocked(prisma.userCommunication.findUnique).mockResolvedValue(null);

      // Act
      const result = await findCommunicationById(ID);

      // Assert
      expect(result).toBeNull();
      expect(prisma.userCommunication.findUnique).toHaveBeenCalledWith({ where: { id: ID }, select: EXPECTED_SELECT });
    });
  });

  describe("createCommunication", () => {
    it("should insert the input and return only the id", async () => {
      // Arrange
      vi.mocked(prisma.userCommunication.create).mockResolvedValue({ id: ID } as never);

      // Act
      const result = await createCommunication(INPUT);

      // Assert
      expect(result).toEqual({ id: ID });
      expect(prisma.userCommunication.create).toHaveBeenCalledWith({ data: INPUT, select: { id: true } });
    });
  });

  describe("updateCommunication", () => {
    it("should update the row by id", async () => {
      // Arrange
      vi.mocked(prisma.userCommunication.update).mockResolvedValue({ id: ID } as never);

      // Act
      const result = await updateCommunication(ID, INPUT);

      // Assert
      expect(result).toEqual({ id: ID });
      expect(prisma.userCommunication.update).toHaveBeenCalledWith({ where: { id: ID }, data: INPUT, select: { id: true } });
    });

    it("should return null when the row no longer exists", async () => {
      // Arrange
      vi.mocked(prisma.userCommunication.update).mockRejectedValue(RECORD_NOT_FOUND);

      // Act
      const result = await updateCommunication(ID, INPUT);

      // Assert
      expect(result).toBeNull();
    });

    it("should rethrow any other database error", async () => {
      // Arrange
      vi.mocked(prisma.userCommunication.update).mockRejectedValue(new Error("Connection lost"));

      // Act and Assert
      await expect(updateCommunication(ID, INPUT)).rejects.toThrow("Connection lost");
    });
  });

  describe("deleteCommunication", () => {
    it("should delete the row by id", async () => {
      // Arrange
      vi.mocked(prisma.userCommunication.delete).mockResolvedValue({ id: ID } as never);

      // Act
      const result = await deleteCommunication(ID);

      // Assert
      expect(result).toEqual({ id: ID });
      expect(prisma.userCommunication.delete).toHaveBeenCalledWith({ where: { id: ID }, select: { id: true } });
    });

    it("should return null when the row was already deleted", async () => {
      // Arrange
      vi.mocked(prisma.userCommunication.delete).mockRejectedValue(RECORD_NOT_FOUND);

      // Act
      const result = await deleteCommunication(ID);

      // Assert
      expect(result).toBeNull();
    });

    it("should rethrow any other database error", async () => {
      // Arrange
      vi.mocked(prisma.userCommunication.delete).mockRejectedValue(new Error("Connection lost"));

      // Act and Assert
      await expect(deleteCommunication(ID)).rejects.toThrow("Connection lost");
    });
  });

  describe("deleteCommunicationsUpdatedBefore", () => {
    const CUTOFF = new Date("2026-11-16T02:00:00.000Z");

    it("should delete rows updated strictly before the cutoff and return the count", async () => {
      // Arrange
      vi.mocked(prisma.userCommunication.deleteMany).mockResolvedValue({ count: 3 });

      // Act
      const result = await deleteCommunicationsUpdatedBefore(CUTOFF);

      // Assert
      expect(result).toBe(3);
      expect(prisma.userCommunication.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { updatedAt: { lt: CUTOFF } } });
    });

    it("should return 0 when no rows are older than the cutoff", async () => {
      // Arrange
      vi.mocked(prisma.userCommunication.deleteMany).mockResolvedValue({ count: 0 });

      // Act
      const result = await deleteCommunicationsUpdatedBefore(CUTOFF);

      // Assert
      expect(result).toBe(0);
    });
  });
});
