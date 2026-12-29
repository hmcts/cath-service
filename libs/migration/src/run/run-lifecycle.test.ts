import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logRunFinished } from "./run-audit.js";
import {
  acquireRun,
  deriveFinalStatus,
  HEARTBEAT_INTERVAL_MS,
  recoverStaleRuns,
  stopActiveMigrationRuns,
  toRunActor,
  trackRun,
  withMigrationLock
} from "./run-lifecycle.js";
import { createRun, findActiveRun, findRunById, findStaleRuns, finishRun, markRunInterrupted, recordHeartbeat } from "./run-queries.js";

vi.mock("./run-queries.js", () => ({
  createRun: vi.fn(),
  findActiveRun: vi.fn(),
  findRunById: vi.fn(),
  findStaleRuns: vi.fn(),
  finishRun: vi.fn(),
  markRunInterrupted: vi.fn(),
  recordHeartbeat: vi.fn()
}));

vi.mock("./run-audit.js", () => ({
  logRunFinished: vi.fn()
}));

const NOW = new Date("2026-11-30T12:00:00Z");
const NEW_RUN = {
  area: "USERS",
  mode: "MIGRATE",
  options: { scope: "ALL" },
  recordTypes: ["USER"],
  actor: { userId: "a", email: "a@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" }
};

describe("run-lifecycle", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findStaleRuns).mockResolvedValue([]);
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    vi.useRealTimers();
  });

  describe("acquireRun", () => {
    it("should recover stale runs, then create the run", async () => {
      // Arrange
      vi.mocked(createRun).mockResolvedValue("run-1");

      // Act
      const result = await acquireRun(NEW_RUN);

      // Assert
      expect(findStaleRuns).toHaveBeenCalled();
      expect(createRun).toHaveBeenCalledWith(NEW_RUN);
      expect(result).toEqual({ kind: "acquired", runId: "run-1" });
    });

    it("should report the active run when the lock is already held (P2002)", async () => {
      // Arrange
      const activeRun = { runId: "run-0", area: "PUBLICATIONS", mode: "MIGRATE", startedByEmail: "other@example.com", startedAt: NOW };
      vi.mocked(createRun).mockRejectedValue(Object.assign(new Error("Unique constraint failed"), { code: "P2002" }));
      vi.mocked(findActiveRun).mockResolvedValue(activeRun);

      // Act
      const result = await acquireRun(NEW_RUN);

      // Assert
      expect(result).toEqual({ kind: "already-running", activeRun });
    });

    it("should rethrow any other error", async () => {
      // Arrange
      vi.mocked(createRun).mockRejectedValue(new Error("db down"));

      // Act & Assert
      await expect(acquireRun(NEW_RUN)).rejects.toThrow("db down");
    });
  });

  describe("withMigrationLock", () => {
    const LOCATIONS_RUN = { ...NEW_RUN, area: "LOCATIONS", options: { dryRunId: "dry-1" }, recordTypes: [] };

    it("should run the work and release the lock with the work's outcome when the lock is free", async () => {
      // Arrange
      vi.mocked(createRun).mockResolvedValue("run-1");
      vi.mocked(finishRun).mockResolvedValue(true);
      const work = vi.fn().mockResolvedValue({ value: "done", outcome: { status: "COMPLETED" } });

      // Act
      const result = await withMigrationLock(LOCATIONS_RUN, work);

      // Assert
      expect(result).toEqual({ kind: "acquired", runId: "run-1", value: "done" });
      expect(createRun).toHaveBeenCalledWith(LOCATIONS_RUN);
      expect(work).toHaveBeenCalledOnce();
      expect(finishRun).toHaveBeenCalledWith("run-1", { status: "COMPLETED" });
    });

    it("should not run the work when another migration holds the lock", async () => {
      // Arrange
      const activeRun = { runId: "run-0", area: "PUBLICATIONS", mode: "MIGRATE", startedByEmail: "b@example.com", startedAt: NOW };
      vi.mocked(createRun).mockRejectedValue(Object.assign(new Error("Unique constraint failed"), { code: "P2002" }));
      vi.mocked(findActiveRun).mockResolvedValue(activeRun);
      const work = vi.fn();

      // Act
      const result = await withMigrationLock(LOCATIONS_RUN, work);

      // Assert
      expect(result).toEqual({ kind: "already-running", activeRun });
      expect(work).not.toHaveBeenCalled();
      expect(finishRun).not.toHaveBeenCalled();
    });

    it("should release the lock as failed and rethrow when the work throws", async () => {
      // Arrange
      vi.mocked(createRun).mockResolvedValue("run-1");
      vi.mocked(finishRun).mockResolvedValue(true);

      // Act
      const promise = withMigrationLock(LOCATIONS_RUN, () => Promise.reject(new Error("boom")));

      // Assert
      await expect(promise).rejects.toThrow("boom");
      expect(finishRun).toHaveBeenCalledWith("run-1", { status: "FAILED", failureReason: "UNEXPECTED_ERROR" });
    });

    it("should beat while the work runs and stop beating once it finishes", async () => {
      // Arrange
      vi.useFakeTimers();
      vi.mocked(createRun).mockResolvedValue("run-1");
      vi.mocked(finishRun).mockResolvedValue(true);
      vi.mocked(recordHeartbeat).mockResolvedValue(true);
      let finishWork: () => void = () => undefined;
      const work = () =>
        new Promise<{ value: null; outcome: { status: string } }>((resolve) => {
          finishWork = () => resolve({ value: null, outcome: { status: "COMPLETED" } });
        });

      // Act
      const promise = withMigrationLock(LOCATIONS_RUN, work);
      await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 2);
      finishWork();
      await promise;
      await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 2);

      // Assert
      expect(recordHeartbeat).toHaveBeenCalledTimes(2);
      expect(recordHeartbeat).toHaveBeenCalledWith("run-1");
    });

    it("should still return the work's result when the lock cannot be released", async () => {
      // Arrange
      vi.mocked(createRun).mockResolvedValue("run-1");
      vi.mocked(finishRun).mockRejectedValue(new Error("db down"));

      // Act
      const result = await withMigrationLock(LOCATIONS_RUN, () => Promise.resolve({ value: 1, outcome: { status: "COMPLETED" } }));

      // Assert
      expect(result).toEqual({ kind: "acquired", runId: "run-1", value: 1 });
      expect(consoleErrorSpy).toHaveBeenCalledWith("Migration lock could not be released: runId=run-1");
    });
  });

  describe("recoverStaleRuns", () => {
    it("should interrupt runs whose heartbeat is over 2 minutes old and write their completion audit", async () => {
      // Arrange
      const run = { runId: "run-1", tallies: [{ recordType: "USER", sourceTotal: 5, migrated: 2, skipped: 0, failed: 0 }] };
      vi.mocked(findStaleRuns).mockResolvedValue([{ runId: "run-1" }]);
      vi.mocked(markRunInterrupted).mockResolvedValue(true);
      vi.mocked(findRunById).mockResolvedValue(run as never);

      // Act
      const recovered = await recoverStaleRuns(NOW);

      // Assert
      expect(recovered).toBe(1);
      expect(findStaleRuns).toHaveBeenCalledWith(new Date("2026-11-30T11:58:00Z"));
      expect(markRunInterrupted).toHaveBeenCalledWith("run-1", new Date("2026-11-30T11:58:00Z"));
      expect(logRunFinished).toHaveBeenCalledWith(run, { status: "FAILED", failureReason: "INTERRUPTED" }, { USER: run.tallies[0] });
    });

    it("should leave a run another pod recovered first, without a second audit entry", async () => {
      // Arrange
      vi.mocked(findStaleRuns).mockResolvedValue([{ runId: "run-1" }]);
      vi.mocked(markRunInterrupted).mockResolvedValue(false);

      // Act
      const recovered = await recoverStaleRuns(NOW);

      // Assert
      expect(recovered).toBe(0);
      expect(logRunFinished).not.toHaveBeenCalled();
    });
  });

  describe("toRunActor", () => {
    it("should keep the admin's ID, email, role and provenance", () => {
      expect(toRunActor({ id: "a", email: "a@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" })).toEqual({
        userId: "a",
        email: "a@example.com",
        role: "SYSTEM_ADMIN",
        provenance: "SSO"
      });
    });

    it("should default a missing role and provenance", () => {
      expect(toRunActor({ id: "a", email: "a@example.com" })).toEqual({ userId: "a", email: "a@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" });
    });
  });

  describe("deriveFinalStatus", () => {
    it.each([
      { input: { hasFailures: false }, expected: { status: "COMPLETED" } },
      { input: { hasFailures: true }, expected: { status: "COMPLETED_WITH_ERRORS" } },
      { input: { hasFailures: true, stopReason: "THRESHOLD_EXCEEDED" as const }, expected: { status: "FAILED", failureReason: "THRESHOLD_EXCEEDED" } },
      { input: { hasFailures: false, stopReason: "INTERRUPTED" as const }, expected: { status: "FAILED", failureReason: "INTERRUPTED" } }
    ])("should derive $expected.status from $input", ({ input, expected }) => {
      expect(deriveFinalStatus(input)).toEqual(expected);
    });
  });

  describe("stopActiveMigrationRuns", () => {
    it("should return straight away when no run is active", async () => {
      await expect(stopActiveMigrationRuns()).resolves.toBeUndefined();
    });

    it("should ask each active run to stop and wait until it releases", async () => {
      // Arrange
      const handle = trackRun("run-1");
      let isReleased = false;

      // Act
      const stopping = stopActiveMigrationRuns().then(() => {
        isReleased = true;
      });
      await Promise.resolve();
      const isStopRequestedBeforeRelease = handle.isStopRequested();
      const wasReleasedEarly = isReleased;
      handle.release();
      await stopping;

      // Assert
      expect(isStopRequestedBeforeRelease).toBe(true);
      expect(wasReleasedEarly).toBe(false);
      expect(isReleased).toBe(true);
    });

    it("should stop waiting after the timeout", async () => {
      // Arrange
      vi.useFakeTimers();
      const handle = trackRun("run-2");

      // Act
      const stopping = stopActiveMigrationRuns(1_000);
      await vi.advanceTimersByTimeAsync(1_000);

      // Assert
      await expect(stopping).resolves.toBeUndefined();
      handle.release();
    });

    it("should not stop a run that has not been asked to", () => {
      // Arrange
      const handle = trackRun("run-3");

      // Act & Assert
      expect(handle.isStopRequested()).toBe(false);
      handle.release();
    });
  });
});
