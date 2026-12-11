import { runScheduledUserMigration, stopActiveMigrationRuns } from "@hmcts/migration";
import { prisma } from "@hmcts/postgres-prisma";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import migrateUsersScheduled from "./migrate-users-scheduled.js";

vi.mock("@hmcts/migration", () => ({
  RUN_STATUS: { IN_PROGRESS: "IN_PROGRESS", COMPLETED: "COMPLETED", COMPLETED_WITH_ERRORS: "COMPLETED_WITH_ERRORS", FAILED: "FAILED" },
  runScheduledUserMigration: vi.fn(),
  stopActiveMigrationRuns: vi.fn()
}));

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: { $disconnect: vi.fn() }
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const TALLIES = { USER: { migrated: 2, skipped: 1, failed: 0 }, SUBSCRIPTION: { migrated: 3, skipped: 0, failed: 0 } };

describe("migrateUsersScheduled", () => {
  let infoSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(prisma.$disconnect).mockResolvedValue(undefined);
    vi.mocked(stopActiveMigrationRuns).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Every log line is asserted in full, so a field added to one (an email, a name) fails a test
  it("should log a completed run's counts at info level, resolve and disconnect", async () => {
    // Arrange
    vi.mocked(runScheduledUserMigration).mockResolvedValue({ kind: "finished", runId: RUN_ID, status: "COMPLETED", tallies: TALLIES });

    // Act
    await migrateUsersScheduled();

    // Assert
    expect(infoSpy).toHaveBeenCalledWith(
      `Scheduled user migration finished: runId=${RUN_ID} status=COMPLETED reason=none users={"migrated":2,"skipped":1,"failed":0} subscriptions={"migrated":3,"skipped":0,"failed":0}`
    );
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
  });

  it("should warn and resolve when the run completed with errors", async () => {
    // Arrange
    vi.mocked(runScheduledUserMigration).mockResolvedValue({ kind: "finished", runId: RUN_ID, status: "COMPLETED_WITH_ERRORS", tallies: TALLIES });

    // Act & Assert
    await expect(migrateUsersScheduled()).resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalledWith(
      `Scheduled user migration finished: runId=${RUN_ID} status=COMPLETED_WITH_ERRORS reason=none users={"migrated":2,"skipped":1,"failed":0} subscriptions={"migrated":3,"skipped":0,"failed":0}`
    );
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
  });

  it("should log an error and throw when the run failed, so the Job exits 1", async () => {
    // Arrange
    vi.mocked(runScheduledUserMigration).mockResolvedValue({
      kind: "finished",
      runId: RUN_ID,
      status: "FAILED",
      failureReason: "THRESHOLD_EXCEEDED",
      tallies: TALLIES
    });

    // Act & Assert
    await expect(migrateUsersScheduled()).rejects.toThrow("Scheduled user migration failed: THRESHOLD_EXCEEDED");
    expect(errorSpy).toHaveBeenCalledWith(
      `Scheduled user migration finished: runId=${RUN_ID} status=FAILED reason=THRESHOLD_EXCEEDED users={"migrated":2,"skipped":1,"failed":0} subscriptions={"migrated":3,"skipped":0,"failed":0}`
    );
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
  });

  it("should refuse with an error and throw when there is no watermark", async () => {
    // Arrange
    vi.mocked(runScheduledUserMigration).mockResolvedValue({ kind: "no-watermark" });

    // Act & Assert
    await expect(migrateUsersScheduled()).rejects.toThrow("a manual All users migration must complete first");
    expect(errorSpy).toHaveBeenCalledWith("Scheduled user migration refused: no completed All users migration or scheduled run to start from");
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
  });

  it("should warn and resolve when another migration holds the lock", async () => {
    // Arrange
    vi.mocked(runScheduledUserMigration).mockResolvedValue({ kind: "already-running", activeRunId: "other-run" });

    // Act
    await migrateUsersScheduled();

    // Assert
    expect(warnSpy).toHaveBeenCalledWith("Scheduled user migration skipped: a migration is already in progress (runId=other-run)");
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
  });

  it("should pass on an unexpected error and still disconnect", async () => {
    // Arrange
    const failure = new Error("db down");
    vi.mocked(runScheduledUserMigration).mockRejectedValue(failure);

    // Act & Assert
    await expect(migrateUsersScheduled()).rejects.toBe(failure);
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
  });

  it("should stop active runs on SIGTERM while running, and remove the handler afterwards", async () => {
    // Arrange
    const listenersBefore = process.listenerCount("SIGTERM");
    vi.mocked(runScheduledUserMigration).mockImplementation(async () => {
      process.emit("SIGTERM");
      return { kind: "finished", runId: RUN_ID, status: "COMPLETED", tallies: TALLIES };
    });

    // Act
    await migrateUsersScheduled();

    // Assert
    expect(stopActiveMigrationRuns).toHaveBeenCalledTimes(1);
    expect(process.listenerCount("SIGTERM")).toBe(listenersBefore);
  });

  it("should abort the signal passed to the run on SIGTERM, so a run not yet tracked does not start", async () => {
    // Arrange
    let signalSeen: AbortSignal | undefined;
    vi.mocked(runScheduledUserMigration).mockImplementation(async (_now, signal) => {
      process.emit("SIGTERM");
      signalSeen = signal;
      return { kind: "stopped-before-start" };
    });

    // Act
    await expect(migrateUsersScheduled()).resolves.toBeUndefined();

    // Assert
    expect(signalSeen?.aborted).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith("Scheduled user migration not started: the pod was asked to stop first");
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
  });

  it("should remove the SIGTERM handler even when the run throws", async () => {
    // Arrange
    const listenersBefore = process.listenerCount("SIGTERM");
    vi.mocked(runScheduledUserMigration).mockRejectedValue(new Error("db down"));

    // Act
    await expect(migrateUsersScheduled()).rejects.toThrow();

    // Assert
    expect(process.listenerCount("SIGTERM")).toBe(listenersBefore);
    expect(stopActiveMigrationRuns).not.toHaveBeenCalled();
  });
});
