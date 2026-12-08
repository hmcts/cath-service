import { logAction } from "@hmcts/system-admin-pages";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { describeRunStartForAudit, logRunFinished } from "./run-audit.js";

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: { MIGRATE_USERS_RUN_FINISHED: "Migrate users run finished" },
  logAction: vi.fn()
}));

const RUN = {
  runId: "run-1",
  area: "USERS",
  mode: "MIGRATE",
  startedByUserId: "admin-id",
  startedByEmail: "admin@example.com",
  startedByRole: "SYSTEM_ADMIN",
  startedByProvenance: "SSO"
};

describe("run-audit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("describeRunStartForAudit", () => {
    it("should list the run ID, mode and chosen options", () => {
      expect(describeRunStartForAudit("run-1", "DRY_RUN", { scope: "DATE_RANGE", lastSignedInFrom: "2026-01-01", lastSignedInTo: "2026-02-01" })).toBe(
        "Run ID: run-1; Mode: DRY_RUN; Scope: DATE_RANGE; Last signed in from: 2026-01-01; Last signed in to: 2026-02-01"
      );
    });

    it("should leave out empty options", () => {
      expect(describeRunStartForAudit("run-1", "MIGRATE", { scope: "ALL", query: "" })).toBe("Run ID: run-1; Mode: MIGRATE; Scope: ALL");
    });
  });

  describe("logRunFinished", () => {
    it("should write the completion entry as the admin who started the run, with the counts", async () => {
      // Act
      await logRunFinished(
        RUN,
        { status: "COMPLETED_WITH_ERRORS" },
        { USER: { migrated: 6, skipped: 1, failed: 1 }, SUBSCRIPTION: { migrated: 7, skipped: 3, failed: 2 } }
      );

      // Assert
      expect(logAction).toHaveBeenCalledWith({
        userId: "admin-id",
        userEmail: "admin@example.com",
        userRole: "SYSTEM_ADMIN",
        userProvenance: "SSO",
        action: "MIGRATE_USERS_RUN_FINISHED",
        details:
          "Run ID: run-1; Mode: MIGRATE; Status: COMPLETED_WITH_ERRORS; User: migrated 6, skipped 1, failed 1; Subscription: migrated 7, skipped 3, failed 2"
      });
    });

    it("should include why a failed run stopped", async () => {
      // Act
      await logRunFinished(RUN, { status: "FAILED", failureReason: "INTERRUPTED" }, {});

      // Assert
      expect(logAction).toHaveBeenCalledWith(expect.objectContaining({ details: "Run ID: run-1; Mode: MIGRATE; Status: FAILED; Reason: INTERRUPTED" }));
    });

    it("should name the action after the area when the area has no action of its own", async () => {
      // Act
      await logRunFinished({ ...RUN, area: "PUBLICATIONS" }, { status: "COMPLETED" }, {});

      // Assert
      expect(logAction).toHaveBeenCalledWith(expect.objectContaining({ action: "PUBLICATIONS_MIGRATION_RUN_FINISHED" }));
    });

    it("should not throw when the audit entry cannot be written", async () => {
      // Arrange
      vi.mocked(logAction).mockRejectedValue(new Error("db down"));

      // Act & Assert
      await expect(logRunFinished(RUN, { status: "COMPLETED" }, {})).resolves.toBeUndefined();
    });
  });
});
