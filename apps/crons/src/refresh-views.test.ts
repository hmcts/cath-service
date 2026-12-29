import { refreshSdpViews } from "@hmcts/publication";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { closeConnections } from "./close-connections.js";
import refreshViews from "./refresh-views.js";

vi.mock("@hmcts/publication", () => ({
  refreshSdpViews: vi.fn()
}));

vi.mock("./close-connections.js", () => ({
  closeConnections: vi.fn()
}));

describe("refresh-views cron", () => {
  let consoleInfoSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(closeConnections).mockResolvedValue(undefined);
    consoleInfoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("should log each refreshed view, resolve and close connections", async () => {
    // Arrange
    vi.mocked(refreshSdpViews).mockResolvedValue([{ view: "sdp_mat_view_artefact" }, { view: "sdp_mat_view_location" }]);

    // Act
    await refreshViews();

    // Assert
    expect(consoleInfoSpy).toHaveBeenCalledWith("[RefreshViews] Refreshed sdp_mat_view_artefact");
    expect(consoleInfoSpy).toHaveBeenCalledWith("[RefreshViews] Refreshed sdp_mat_view_location");
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(closeConnections).toHaveBeenCalledExactlyOnceWith("[RefreshViews]");
  });

  it("should log each failure with the view name, throw a summary error and still close connections", async () => {
    // Arrange
    vi.mocked(refreshSdpViews).mockResolvedValue([
      { view: "sdp_mat_view_artefact", error: 'relation "sdp_mat_view_artefact" does not exist' },
      { view: "sdp_mat_view_location" },
      { view: "sdp_mat_view_pi_user", error: 'relation "sdp_mat_view_pi_user" does not exist' },
      { view: "sdp_mat_view_subscription" }
    ]);

    // Act & Assert
    await expect(refreshViews()).rejects.toThrow("2 view(s) failed to refresh");
    expect(consoleErrorSpy).toHaveBeenCalledWith('[RefreshViews] Failed to refresh sdp_mat_view_artefact: relation "sdp_mat_view_artefact" does not exist');
    expect(consoleErrorSpy).toHaveBeenCalledWith('[RefreshViews] Failed to refresh sdp_mat_view_pi_user: relation "sdp_mat_view_pi_user" does not exist');
    expect(consoleInfoSpy).toHaveBeenCalledWith("[RefreshViews] Refreshed sdp_mat_view_location");
    expect(closeConnections).toHaveBeenCalledExactlyOnceWith("[RefreshViews]");
  });

  it("should close connections when the refresh itself rejects", async () => {
    // Arrange
    vi.mocked(refreshSdpViews).mockRejectedValue(new Error("Connection refused"));

    // Act & Assert
    await expect(refreshViews()).rejects.toThrow("Connection refused");
    expect(closeConnections).toHaveBeenCalledExactlyOnceWith("[RefreshViews]");
  });
});
