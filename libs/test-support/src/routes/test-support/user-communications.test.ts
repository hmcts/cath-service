import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./user-communications.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    userCommunication: {
      create: vi.fn()
    }
  }
}));

import { prisma } from "@hmcts/postgres-prisma";

describe("user-communications route", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockRequest = { body: {} };
    mockResponse = {
      json: vi.fn().mockReturnThis(),
      status: vi.fn().mockReturnThis()
    };
  });

  describe("POST", () => {
    it("should create a communication and return 201 with its id", async () => {
      // Arrange
      mockRequest.body = { communicationType: "VENUE", message: "E2E_1_Court closed", welshMessage: "E2E_1_Llys ar gau", locationIds: [9001] };
      vi.mocked(prisma.userCommunication.create).mockResolvedValue({ id: "comm-1" } as any);

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(prisma.userCommunication.create).toHaveBeenCalledWith({
        data: {
          communicationType: "VENUE",
          message: "E2E_1_Court closed",
          welshMessage: "E2E_1_Llys ar gau",
          userRoles: [],
          userProvenances: [],
          locationIds: [9001],
          subJurisdictionIds: []
        },
        select: { id: true }
      });
      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(mockResponse.json).toHaveBeenCalledWith({ id: "comm-1" });
    });

    it("should store a null Welsh message when none is given", async () => {
      // Arrange
      mockRequest.body = { communicationType: "ALL_USERS", message: "E2E_1_Maintenance" };
      vi.mocked(prisma.userCommunication.create).mockResolvedValue({ id: "comm-2" } as any);

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(prisma.userCommunication.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ welshMessage: null }) }));
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it.each([undefined, "UNKNOWN", "all_users"])("should return 400 when communicationType is %j", async (communicationType) => {
      // Arrange
      mockRequest.body = { communicationType, message: "E2E_1_Maintenance" };

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(prisma.userCommunication.create).not.toHaveBeenCalled();
    });

    it.each([undefined, "", "   ", 42])("should return 400 when message is %j", async (message) => {
      // Arrange
      mockRequest.body = { communicationType: "ALL_USERS", message };

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: "message must be a non-empty string" });
    });

    it.each([{ welshMessage: 1 }, { userRoles: "VERIFIED" }, { userProvenances: [1] }, { locationIds: ["9001"] }, { subJurisdictionIds: [1.5] }])(
      "should return 400 for invalid optional field %j",
      async (field) => {
        // Arrange
        mockRequest.body = { communicationType: "ALL_USERS", message: "E2E_1_Maintenance", ...field };

        // Act
        await POST(mockRequest as Request, mockResponse as Response);

        // Assert
        expect(mockResponse.status).toHaveBeenCalledWith(400);
        expect(prisma.userCommunication.create).not.toHaveBeenCalled();
      }
    );

    it.each([{ message: "a".repeat(1_001) }, { message: "E2E_1_Maintenance", welshMessage: "a".repeat(1_001) }])(
      "should return 400 when a message is longer than 1000 characters",
      async (fields) => {
        // Arrange
        mockRequest.body = { communicationType: "ALL_USERS", ...fields };

        // Act
        await POST(mockRequest as Request, mockResponse as Response);

        // Assert
        expect(mockResponse.status).toHaveBeenCalledWith(400);
        expect(mockResponse.json).toHaveBeenCalledWith({ error: "message and welshMessage must be 1000 characters or fewer" });
        expect(prisma.userCommunication.create).not.toHaveBeenCalled();
      }
    );

    it("should accept messages of exactly 1000 characters", async () => {
      // Arrange
      mockRequest.body = { communicationType: "ALL_USERS", message: "a".repeat(1_000), welshMessage: "b".repeat(1_000) };
      vi.mocked(prisma.userCommunication.create).mockResolvedValue({ id: "comm-3" } as any);

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it("should return 400 when there is no body", async () => {
      // Arrange
      mockRequest.body = undefined;

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it("should return 500 when the create fails", async () => {
      // Arrange
      mockRequest.body = { communicationType: "ALL_USERS", message: "E2E_1_Maintenance" };
      vi.mocked(prisma.userCommunication.create).mockRejectedValue(new Error("db down"));

      // Act
      await POST(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: "Failed to create user communication" });
    });
  });
});
