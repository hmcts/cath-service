import { prisma } from "@hmcts/postgres-prisma";
import { cleanupByPrefix, emptyCounts, type PrefixCleanupResult } from "@hmcts/test-data-cleanup";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupRunByPrefix } from "./test-data-cleanup.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    testDataCleanupRequest: { deleteMany: vi.fn() },
    userCommunication: { deleteMany: vi.fn() }
  }
}));

vi.mock("@hmcts/test-data-cleanup", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/test-data-cleanup")>()),
  cleanupByPrefix: vi.fn()
}));

const PREFIX = "E2E_1764601234567_";

function dataResult(overrides: Partial<PrefixCleanupResult> = {}): PrefixCleanupResult {
  return {
    prefix: PREFIX,
    deleted: 4,
    details: { ...emptyCounts(), users: 1, locations: 1, artefacts: 1, subscriptions: 1 },
    blobFiles: { artefact: 1, publications: 0 },
    blobFailures: [],
    skippedSteps: [],
    failures: [],
    ...overrides
  };
}

describe("cleanupRunByPrefix", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(cleanupByPrefix).mockResolvedValue(dataResult());
    vi.mocked(prisma.testDataCleanupRequest.deleteMany).mockResolvedValue({ count: 2 } as never);
    vi.mocked(prisma.userCommunication.deleteMany).mockResolvedValue({ count: 1 } as never);
  });

  it("should clean up the run's test data and then delete the clean-up requests its journeys raised", async () => {
    // Act
    const result = await cleanupRunByPrefix(PREFIX);

    // Assert
    expect(cleanupByPrefix).toHaveBeenCalledWith(PREFIX);
    expect(result).toEqual({ ...dataResult(), cleanupRequests: 2, userCommunications: 1 });
    expect(vi.mocked(cleanupByPrefix).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(prisma.testDataCleanupRequest.deleteMany).mock.invocationCallOrder[0]
    );
  });

  it("should only delete requests whose prefix starts with the run prefix, matching underscores literally", async () => {
    // Act
    await cleanupRunByPrefix(PREFIX);

    // Assert
    expect(prisma.testDataCleanupRequest.deleteMany).toHaveBeenCalledWith({ where: { prefix: { startsWith: "E2E\\_1764601234567\\_" } } });
  });

  it("should still return the data clean-up result, with the error, when the requests cannot be deleted", async () => {
    // Arrange
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(prisma.testDataCleanupRequest.deleteMany).mockRejectedValue(new Error("connection reset"));

    // Act
    const result = await cleanupRunByPrefix(PREFIX);

    // Assert
    expect(result).toEqual({ ...dataResult(), cleanupRequests: 0, cleanupRequestsError: "connection reset", userCommunications: 1 });
    expect(consoleSpy).toHaveBeenCalledWith(`Failed to delete clean-up requests for prefix ${PREFIX}:`, expect.any(Error));
  });

  it("should delete user communications whose message starts with the run prefix, matching underscores literally", async () => {
    // Act
    const result = await cleanupRunByPrefix(PREFIX);

    // Assert
    expect(prisma.userCommunication.deleteMany).toHaveBeenCalledWith({ where: { message: { startsWith: "E2E\\_1764601234567\\_" } } });
    expect(result.userCommunications).toBe(1);
  });

  it("should still delete the clean-up requests, and return the error, when user communications cannot be deleted", async () => {
    // Arrange
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(prisma.userCommunication.deleteMany).mockRejectedValue(new Error("connection reset"));

    // Act
    const result = await cleanupRunByPrefix(PREFIX);

    // Assert
    expect(result).toEqual({ ...dataResult(), cleanupRequests: 2, userCommunications: 0, userCommunicationsError: "connection reset" });
    expect(consoleSpy).toHaveBeenCalledWith(`Failed to delete user communications for prefix ${PREFIX}:`, expect.any(Error));
  });
});
