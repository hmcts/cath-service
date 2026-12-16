import { deleteExpiredCommunications } from "@hmcts/user-communication/retention";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { closeConnections } from "./close-connections.js";
import expiredUserCommunications from "./expired-user-communications.js";

vi.mock("@hmcts/user-communication/retention", () => ({
  deleteExpiredCommunications: vi.fn()
}));

vi.mock("./close-connections.js", () => ({
  closeConnections: vi.fn().mockResolvedValue(undefined)
}));

describe("expiredUserCommunications", () => {
  let consoleInfoSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleInfoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("should delete expired communications, log the count and cutoff and close connections", async () => {
    // Arrange
    vi.mocked(deleteExpiredCommunications).mockResolvedValue({ cutoff: new Date("2026-11-16T02:00:00.000Z"), deleted: 5 });

    // Act
    await expiredUserCommunications();

    // Assert
    expect(deleteExpiredCommunications).toHaveBeenCalledTimes(1);
    expect(consoleInfoSpy).toHaveBeenCalledWith("[ExpiredUserCommunications] Deleted 5 user_communication rows last updated before 2026-11-16T02:00:00.000Z");
    expect(closeConnections).toHaveBeenCalledExactlyOnceWith("[ExpiredUserCommunications]");
  });

  it("should propagate a deletion failure and still close connections", async () => {
    // Arrange
    vi.mocked(deleteExpiredCommunications).mockRejectedValue(new Error("Database unavailable"));

    // Act
    const result = expiredUserCommunications();

    // Assert
    await expect(result).rejects.toThrow("Database unavailable");
    expect(consoleInfoSpy).not.toHaveBeenCalled();
    expect(closeConnections).toHaveBeenCalledExactlyOnceWith("[ExpiredUserCommunications]");
  });
});
