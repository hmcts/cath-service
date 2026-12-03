import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, POST } from "./users.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    user: {
      create: vi.fn(),
      deleteMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn()
    },
    listType: { findMany: vi.fn() }
  }
}));

import { prisma } from "@hmcts/postgres-prisma";

describe("users routes", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRequest = {
      body: {},
      query: {}
    };
    mockResponse = {
      json: vi.fn().mockReturnThis(),
      status: vi.fn().mockReturnThis()
    };
    consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  describe("GET", () => {
    it("should return the user with that email", async () => {
      // Arrange
      mockRequest.query = { email: "Parity.Admin@example.com" };
      vi.mocked(prisma.user.findFirst).mockResolvedValue({
        userId: "user-1",
        email: "parity.admin@example.com",
        role: "SYSTEM_ADMIN",
        userProvenance: "SSO"
      } as any);

      // Act
      await GET(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { email: { equals: "Parity.Admin@example.com", mode: "insensitive" } },
        orderBy: [{ lastSignedInDate: { sort: "desc", nulls: "last" } }, { createdDate: "desc" }]
      });
      expect(mockResponse.json).toHaveBeenCalledWith({ userId: "user-1", email: "parity.admin@example.com", role: "SYSTEM_ADMIN", userProvenance: "SSO" });
    });

    it("should return the user with that provenance id, which is unique, without looking by email", async () => {
      // Arrange
      mockRequest.query = { userProvenanceId: "parity-admin", email: "shared@example.com" };
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        userId: "user-2",
        email: "shared@example.com",
        role: "SYSTEM_ADMIN",
        userProvenance: "SSO"
      } as any);

      // Act
      await GET(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { userProvenanceId: "parity-admin" } });
      expect(prisma.user.findFirst).not.toHaveBeenCalled();
      expect(mockResponse.json).toHaveBeenCalledWith({ userId: "user-2", email: "shared@example.com", role: "SYSTEM_ADMIN", userProvenance: "SSO" });
    });

    it("should return 404 when no user has that provenance id", async () => {
      // Arrange
      mockRequest.query = { userProvenanceId: "nobody" };
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      // Act
      await GET(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(404);
    });

    it("should return 400 when email is missing", async () => {
      // Arrange
      mockRequest.query = {};

      // Act
      await GET(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(prisma.user.findFirst).not.toHaveBeenCalled();
    });

    it("should return 404 when no user has that email", async () => {
      // Arrange
      mockRequest.query = { email: "nobody@example.com" };
      vi.mocked(prisma.user.findFirst).mockResolvedValue(null);

      // Act
      await GET(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(404);
    });
  });

  describe("POST", () => {
    it("should create user with required fields", async () => {
      // Arrange
      mockRequest.body = {
        email: "test@example.com",
        firstName: "John",
        surname: "Doe"
      };
      const mockUser = {
        userId: "user1",
        email: "test@example.com",
        firstName: "John",
        surname: "Doe"
      };
      vi.mocked(prisma.user.create).mockResolvedValue(mockUser as any);

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(mockResponse.json).toHaveBeenCalledWith({
        userId: "user1",
        email: "test@example.com",
        firstName: "John",
        surname: "Doe"
      });
    });

    it("should create a user with its created, last signed in and last verified dates and list types by name", async () => {
      // Arrange
      mockRequest.body = {
        email: "e2e-reverse@test.hmcts.net",
        firstName: "Ai",
        surname: "User",
        userProvenance: "CFT_IDAM",
        userProvenanceId: "E2E_REVERSE_changed",
        createdDate: "2001-01-02T09:00:00Z",
        lastSignedInDate: "2001-01-20T09:00:00Z",
        lastVerifiedDate: "2001-01-03T09:00:00Z",
        listTypeNames: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"],
        listLanguage: ["ENGLISH"]
      };
      vi.mocked(prisma.listType.findMany).mockResolvedValue([
        { id: 11, name: "CIVIL_DAILY_CAUSE_LIST" },
        { id: 12, name: "FAMILY_DAILY_CAUSE_LIST" }
      ] as any);
      vi.mocked(prisma.user.create).mockResolvedValue({ userId: "user1" } as any);

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(prisma.listType.findMany).toHaveBeenCalledWith({
        where: { name: { in: ["CIVIL_DAILY_CAUSE_LIST", "FAMILY_DAILY_CAUSE_LIST"] } },
        select: { id: true, name: true }
      });
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          createdDate: new Date("2001-01-02T09:00:00Z"),
          lastSignedInDate: new Date("2001-01-20T09:00:00Z"),
          lastVerifiedDate: new Date("2001-01-03T09:00:00Z"),
          subscriptionListTypes: { create: { listTypeIds: [11, 12], listLanguage: ["ENGLISH"] } }
        })
      });
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it.each([
      { name: "a created date that is not a date", body: { createdDate: "not a date" } },
      { name: "a last verified date that is not a date", body: { lastVerifiedDate: "not a date" } },
      { name: "an unknown list type name", body: { listTypeNames: ["NOT_A_LIST"] } }
    ])("should reject $name", async ({ body }) => {
      // Arrange
      mockRequest.body = { email: "a@b.c", firstName: "A", surname: "B", ...body };
      vi.mocked(prisma.listType.findMany).mockResolvedValue([] as any);

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it("should create user with optional fields", async () => {
      // Arrange
      mockRequest.body = {
        email: "test@example.com",
        firstName: "John",
        surname: "Doe",
        userProvenance: "CRIME_IDAM",
        userProvenanceId: "custom-id",
        role: "SYSTEM_ADMIN"
      };
      vi.mocked(prisma.user.create).mockResolvedValue({
        userId: "user1",
        ...mockRequest.body
      } as any);

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          email: "test@example.com",
          firstName: "John",
          surname: "Doe",
          userProvenance: "CRIME_IDAM",
          userProvenanceId: "custom-id",
          role: "SYSTEM_ADMIN"
        }
      });
    });

    it("should use default values for optional fields", async () => {
      // Arrange
      mockRequest.body = {
        email: "test@example.com",
        firstName: "John",
        surname: "Doe"
      };
      vi.mocked(prisma.user.create).mockResolvedValue({
        userId: "user1",
        email: "test@example.com",
        firstName: "John",
        surname: "Doe"
      } as any);

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userProvenance: "PI_AAD",
          role: "VERIFIED"
        })
      });
    });

    it("should return 400 when email is missing", async () => {
      // Arrange
      mockRequest.body = { firstName: "John", surname: "Doe" };

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith({
        error: "email, firstName, and surname are required"
      });
    });

    it("should return 400 when firstName is missing", async () => {
      // Arrange
      mockRequest.body = { email: "test@example.com", surname: "Doe" };

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it("should return 400 when surname is missing", async () => {
      // Arrange
      mockRequest.body = { email: "test@example.com", firstName: "John" };

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it("should return 500 on database error", async () => {
      // Arrange
      mockRequest.body = { email: "test@example.com", firstName: "John", surname: "Doe" };
      vi.mocked(prisma.user.create).mockRejectedValue(new Error("DB error"));

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: "Failed to create test user" });
      expect(consoleSpy).toHaveBeenCalled();
    });
  });

  describe("DELETE", () => {
    it("should delete users by userIds", async () => {
      // Arrange
      mockRequest.body = { userIds: ["user1", "user2", "user3"] };
      vi.mocked(prisma.user.deleteMany).mockResolvedValue({ count: 3 } as any);

      // Act
      await DELETE(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(prisma.user.deleteMany).toHaveBeenCalledWith({
        where: { userId: { in: ["user1", "user2", "user3"] } }
      });
      expect(mockResponse.json).toHaveBeenCalledWith({ deleted: 3 });
    });

    it("should return 400 when userIds is missing", async () => {
      // Arrange
      mockRequest.body = {};

      // Act
      await DELETE(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: "userIds array is required" });
    });

    it("should return 400 when userIds is not an array", async () => {
      // Arrange
      mockRequest.body = { userIds: "not-array" };

      // Act
      await DELETE(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it("should return 400 when userIds array is empty", async () => {
      // Arrange
      mockRequest.body = { userIds: [] };

      // Act
      await DELETE(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it("should return 500 on database error", async () => {
      // Arrange
      mockRequest.body = { userIds: ["user1"] };
      vi.mocked(prisma.user.deleteMany).mockRejectedValue(new Error("DB error"));

      // Act
      await DELETE(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: "Failed to delete test users" });
      expect(consoleSpy).toHaveBeenCalled();
    });
  });
});
