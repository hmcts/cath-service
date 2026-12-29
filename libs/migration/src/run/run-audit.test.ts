import { logAction } from "@hmcts/system-admin-pages";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { describeRunStartForAudit, logRunFinished, logScheduledRunStarted } from "./run-audit.js";

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: {
    MIGRATE_USERS_RUN_FINISHED: "Migrate users run finished",
    MIGRATE_USERS_SCHEDULED_RUN_STARTED: "Migrate users scheduled run started",
    MIGRATE_REVERSE_USERS_RUN_FINISHED: "Reverse migrate users run finished"
  },
  logAction: vi.fn()
}));

const NULL_ACTOR = { userId: null, userEmail: null, userRole: null, userProvenance: null };

const RUN = {
  runId: "run-1",
  area: "USERS",
  mode: "MIGRATE",
  triggerType: "MANUAL",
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
    it("should record the gating dry run of a reverse migration in its start entry", () => {
      expect(describeRunStartForAudit("run-2", "MIGRATE", { scope: "ALL", dryRunId: "run-1" })).toBe(
        "Run ID: run-2; Mode: MIGRATE; Scope: ALL; Dry run id: run-1"
      );
    });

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
    it("should name a reverse users run's completion entry", async () => {
      // Act
      await logRunFinished({ ...RUN, area: "REVERSE_USERS" }, { status: "COMPLETED" }, { USER: { migrated: 1, skipped: 0, failed: 0 } });

      // Assert
      expect(logAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: "REVERSE_MIGRATE_USERS_RUN_FINISHED", details: expect.stringContaining("Run ID: run-1") })
      );
    });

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

    it("should write a scheduled run's completion entry with no actor and say it was scheduled", async () => {
      // Arrange
      const scheduledRun = { ...RUN, triggerType: "SCHEDULED", startedByUserId: null, startedByEmail: null, startedByRole: null, startedByProvenance: null };

      // Act
      await logRunFinished(scheduledRun, { status: "COMPLETED" }, { USER: { migrated: 2, skipped: 0, failed: 0 } });

      // Assert
      expect(logAction).toHaveBeenCalledWith({
        ...NULL_ACTOR,
        action: "MIGRATE_USERS_RUN_FINISHED",
        details: "Run ID: run-1; Mode: MIGRATE; Trigger: Scheduled; Status: COMPLETED; User: migrated 2, skipped 0, failed 0"
      });
    });
  });

  describe("logScheduledRunStarted", () => {
    it("should write the start entry with no actor, the chosen window and the trigger", async () => {
      // Act
      await logScheduledRunStarted("run-1", "MIGRATE", {
        scope: "DATE_RANGE",
        lastSignedInFrom: "2026-12-01",
        lastSignedInTo: "2026-12-03",
        watermark: "2026-12-02T02:00:00.000Z"
      });

      // Assert
      expect(logAction).toHaveBeenCalledWith({
        ...NULL_ACTOR,
        action: "MIGRATE_USERS_SCHEDULED_RUN_STARTED",
        details:
          "Run ID: run-1; Mode: MIGRATE; Scope: DATE_RANGE; Last signed in from: 2026-12-01; Last signed in to: 2026-12-03; Watermark: 2026-12-02T02:00:00.000Z; Trigger: Scheduled"
      });
    });

    it("should not throw when the start entry cannot be written", async () => {
      // Arrange
      vi.mocked(logAction).mockRejectedValue(new Error("db down"));

      // Act & Assert
      await expect(logScheduledRunStarted("run-1", "MIGRATE", { scope: "ALL" })).resolves.toBeUndefined();
    });
  });
});
