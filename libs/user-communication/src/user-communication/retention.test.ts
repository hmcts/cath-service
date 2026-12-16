import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteCommunicationsUpdatedBefore } from "./management-queries.js";
import { deleteExpiredCommunications } from "./retention.js";

vi.mock("./management-queries.js", () => ({
  deleteCommunicationsUpdatedBefore: vi.fn()
}));

describe("deleteExpiredCommunications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should delete communications last updated more than 30 days ago and return the cutoff and count", async () => {
    // Arrange
    const now = new Date("2026-12-16T02:00:00.000Z");
    vi.mocked(deleteCommunicationsUpdatedBefore).mockResolvedValue(4);

    // Act
    const result = await deleteExpiredCommunications(now);

    // Assert
    const expectedCutoff = new Date("2026-11-16T02:00:00.000Z");
    expect(deleteCommunicationsUpdatedBefore).toHaveBeenCalledExactlyOnceWith(expectedCutoff);
    expect(result).toEqual({ cutoff: expectedCutoff, deleted: 4 });
  });

  it("should use an exact 30 x 24 hour cutoff across a BST to GMT change", async () => {
    // Arrange
    const now = new Date("2026-11-15T02:00:00.000Z");
    vi.mocked(deleteCommunicationsUpdatedBefore).mockResolvedValue(0);

    // Act
    const result = await deleteExpiredCommunications(now);

    // Assert
    expect(result.cutoff.toISOString()).toBe("2026-10-16T02:00:00.000Z");
    expect(now.getTime() - result.cutoff.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it("should use the current time when no date is given", async () => {
    // Arrange
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T02:00:00.000Z"));
    vi.mocked(deleteCommunicationsUpdatedBefore).mockResolvedValue(0);

    // Act
    const result = await deleteExpiredCommunications();

    // Assert
    expect(result.cutoff.toISOString()).toBe("2026-11-16T02:00:00.000Z");
  });

  it("should propagate a query error", async () => {
    // Arrange
    vi.mocked(deleteCommunicationsUpdatedBefore).mockRejectedValue(new Error("Database unavailable"));

    // Act
    const result = deleteExpiredCommunications(new Date("2026-12-16T02:00:00.000Z"));

    // Assert
    await expect(result).rejects.toThrow("Database unavailable");
  });
});
