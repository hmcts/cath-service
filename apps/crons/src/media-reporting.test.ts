import { runMediaApplicationReport } from "@hmcts/media-reporting";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { closeConnections } from "./close-connections.js";
import mediaReporting from "./media-reporting.js";

vi.mock("@hmcts/media-reporting", () => ({
  runMediaApplicationReport: vi.fn()
}));

vi.mock("./close-connections.js", () => ({
  closeConnections: vi.fn().mockResolvedValue(undefined)
}));

describe("media-reporting cron", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should run the media application report and close connections", async () => {
    // Arrange
    vi.mocked(runMediaApplicationReport).mockResolvedValue();

    // Act
    await mediaReporting();

    // Assert
    expect(runMediaApplicationReport).toHaveBeenCalledTimes(1);
    expect(closeConnections).toHaveBeenCalledExactlyOnceWith("[media-reporting]");
  });

  it("should pass errors through unchanged and still close connections", async () => {
    // Arrange
    const error = new Error("Report failed");
    vi.mocked(runMediaApplicationReport).mockRejectedValue(error);

    // Act & Assert
    await expect(mediaReporting()).rejects.toBe(error);
    expect(closeConnections).toHaveBeenCalledExactlyOnceWith("[media-reporting]");
  });
});
