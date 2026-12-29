import { logAction } from "@hmcts/system-admin-pages";
import { describe, expect, it, vi } from "vitest";
import { logRunFinished } from "../run/run-audit.js";

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: { MIGRATE_USERS_RUN_FINISHED: "Migrate users run finished", MIGRATE_PUBLICATIONS_RUN_FINISHED: "Migrate publications run finished" },
  logAction: vi.fn()
}));

describe("logRunFinished for publications", () => {
  it("should write the publications completion entry with the artefact and file counts", async () => {
    // Act
    await logRunFinished(
      {
        runId: "run-1",
        area: "PUBLICATIONS",
        mode: "MIGRATE",
        startedByUserId: "admin-id",
        startedByEmail: "admin@example.com",
        startedByRole: "SYSTEM_ADMIN",
        startedByProvenance: "SSO"
      },
      { status: "COMPLETED_WITH_ERRORS" },
      { ARTEFACT: { migrated: 5, skipped: 0, failed: 9 }, FILE: { migrated: 8, skipped: 10, failed: 1 } }
    );

    // Assert
    expect(logAction).toHaveBeenCalledWith({
      userId: "admin-id",
      userEmail: "admin@example.com",
      userRole: "SYSTEM_ADMIN",
      userProvenance: "SSO",
      action: "MIGRATE_PUBLICATIONS_RUN_FINISHED",
      details: "Run ID: run-1; Mode: MIGRATE; Status: COMPLETED_WITH_ERRORS; Artefact: migrated 5, skipped 0, failed 9; File: migrated 8, skipped 10, failed 1"
    });
  });
});
