import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { refreshSdpView, SDP_VIEWS } from "./queries.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    $executeRawUnsafe: vi.fn()
  }
}));

describe("sdp-views queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("SDP_VIEWS", () => {
    it("should list the four SDP views in legacy refresh order", () => {
      // Assert
      expect(SDP_VIEWS).toEqual(["sdp_mat_view_artefact", "sdp_mat_view_location", "sdp_mat_view_pi_user", "sdp_mat_view_subscription"]);
    });
  });

  describe("refreshSdpView", () => {
    it("should refresh the given materialised view", async () => {
      // Arrange
      vi.mocked(prisma.$executeRawUnsafe).mockResolvedValue(0);

      // Act
      await refreshSdpView("sdp_mat_view_location");

      // Assert
      expect(prisma.$executeRawUnsafe).toHaveBeenCalledWith("REFRESH MATERIALIZED VIEW sdp_mat_view_location");
    });

    it("should propagate a refresh failure", async () => {
      // Arrange
      vi.mocked(prisma.$executeRawUnsafe).mockRejectedValue(new Error('relation "sdp_mat_view_artefact" does not exist'));

      // Act & Assert
      await expect(refreshSdpView("sdp_mat_view_artefact")).rejects.toThrow('relation "sdp_mat_view_artefact" does not exist');
    });
  });
});
