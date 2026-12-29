import { emptyCounts } from "@hmcts/test-data-cleanup";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupRunByPrefix, type RunCleanupResult } from "../../test-data-cleanup.js";
import { DELETE } from "./cleanup.js";

vi.mock("../../test-data-cleanup.js", () => ({
  cleanupRunByPrefix: vi.fn()
}));

describe("cleanup route", () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRequest = { body: {} };
    mockResponse = {
      json: vi.fn().mockReturnThis(),
      status: vi.fn().mockReturnThis()
    };
  });

  describe("DELETE", () => {
    it.each([
      [{}, "prefix is required"],
      [{ prefix: 123 }, "prefix is required"],
      [{ prefix: "test" }, "prefix must be at least 5 characters to prevent accidental deletion"]
    ])("should return 400 for body %j", async (body, error) => {
      // Arrange
      mockRequest.body = body;

      // Act
      await DELETE(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(400);
      expect(mockResponse.json).toHaveBeenCalledWith({ error });
      expect(cleanupRunByPrefix).not.toHaveBeenCalled();
    });

    it("should clean up by prefix and return the counts and blob files", async () => {
      // Arrange
      mockRequest.body = { prefix: "E2E_123_" };
      const result = buildResult({ deleted: 3, blobFiles: { artefact: 2, publications: 1 } });
      vi.mocked(cleanupRunByPrefix).mockResolvedValue(result);

      // Act
      await DELETE(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(cleanupRunByPrefix).toHaveBeenCalledWith("E2E_123_");
      expect(mockResponse.status).not.toHaveBeenCalled();
      expect(mockResponse.json).toHaveBeenCalledWith(result);
    });

    it("should return 500 with the result when a database step fails", async () => {
      // Arrange
      mockRequest.body = { prefix: "E2E_123_" };
      const result = buildResult({ failures: [{ step: "listTypes", error: "Foreign key constraint violated" }] });
      vi.mocked(cleanupRunByPrefix).mockResolvedValue(result);

      // Act
      await DELETE(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: "Failed to cleanup test data", ...result });
    });

    it("should return 500 with the result when the run's user communications cannot be deleted", async () => {
      // Arrange
      mockRequest.body = { prefix: "E2E_123_" };
      const result = buildResult({ userCommunicationsError: "connection reset" });
      vi.mocked(cleanupRunByPrefix).mockResolvedValue(result);

      // Act
      await DELETE(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: "Failed to cleanup test data", ...result });
    });

    it("should return 500 with the result when the run's clean-up requests cannot be deleted", async () => {
      // Arrange
      mockRequest.body = { prefix: "E2E_123_" };
      const result = buildResult({ cleanupRequestsError: "connection reset" });
      vi.mocked(cleanupRunByPrefix).mockResolvedValue(result);

      // Act
      await DELETE(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).toHaveBeenCalledWith(500);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: "Failed to cleanup test data", ...result });
    });

    it("should report failed blob deletes without returning 500", async () => {
      // Arrange
      mockRequest.body = { prefix: "E2E_123_" };
      const result = buildResult({ blobFailures: [{ artefactId: "a-1", error: "Storage unavailable" }], skippedSteps: ["locations", "listTypes"] });
      vi.mocked(cleanupRunByPrefix).mockResolvedValue(result);

      // Act
      await DELETE(mockRequest as Request, mockResponse as Response);

      // Assert
      expect(mockResponse.status).not.toHaveBeenCalled();
      expect(mockResponse.json).toHaveBeenCalledWith(expect.objectContaining({ blobFailures: result.blobFailures, skippedSteps: ["locations", "listTypes"] }));
    });
  });
});

function buildResult(overrides: Partial<RunCleanupResult> = {}): RunCleanupResult {
  return {
    prefix: "E2E_123_",
    deleted: 0,
    details: emptyCounts(),
    cleanupRequests: 0,
    userCommunications: 0,
    blobFiles: { artefact: 0, publications: 0 },
    blobFailures: [],
    skippedSteps: [],
    failures: [],
    ...overrides
  };
}
