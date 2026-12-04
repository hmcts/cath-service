import { beforeEach, describe, expect, it, vi } from "vitest";
import { refreshSdpView } from "./queries.js";
import { refreshSdpViews } from "./service.js";

vi.mock("./queries.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./queries.js")>()),
  refreshSdpView: vi.fn()
}));

describe("refreshSdpViews", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(refreshSdpView).mockResolvedValue(undefined);
  });

  it("should refresh all four views in order and report each as successful", async () => {
    // Act
    const result = await refreshSdpViews();

    // Assert
    expect(vi.mocked(refreshSdpView).mock.calls.map(([view]) => view)).toEqual([
      "sdp_mat_view_artefact",
      "sdp_mat_view_location",
      "sdp_mat_view_pi_user",
      "sdp_mat_view_subscription"
    ]);
    expect(result).toEqual([
      { view: "sdp_mat_view_artefact" },
      { view: "sdp_mat_view_location" },
      { view: "sdp_mat_view_pi_user" },
      { view: "sdp_mat_view_subscription" }
    ]);
  });

  it("should still refresh the remaining views when the first refresh fails", async () => {
    // Arrange
    vi.mocked(refreshSdpView).mockRejectedValueOnce(new Error('relation "sdp_mat_view_artefact" does not exist'));

    // Act
    const result = await refreshSdpViews();

    // Assert
    expect(refreshSdpView).toHaveBeenCalledTimes(4);
    expect(result[0]).toEqual({ view: "sdp_mat_view_artefact", error: 'relation "sdp_mat_view_artefact" does not exist' });
    expect(result.slice(1).every((entry) => entry.error === undefined)).toBe(true);
  });

  it("should report only the failed view when a later refresh fails", async () => {
    // Arrange
    vi.mocked(refreshSdpView).mockImplementation(async (view) => {
      if (view === "sdp_mat_view_subscription") {
        throw "lock timeout";
      }
    });

    // Act
    const result = await refreshSdpViews();

    // Assert
    expect(result.filter((entry) => entry.error)).toEqual([{ view: "sdp_mat_view_subscription", error: "lock timeout" }]);
  });
});
