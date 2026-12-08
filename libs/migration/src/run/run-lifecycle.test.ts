import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logRunFinished } from "./run-audit.js";
import { acquireRun, deriveFinalStatus, recoverStaleRuns, stopActiveMigrationRuns, toRunActor, trackRun } from "./run-lifecycle.js";
import { createRun, findActiveRun, findRunById, findStaleRuns, markRunInterrupted } from "./run-queries.js";

vi.mock("./run-queries.js", () => ({
  createRun: vi.fn(),
  findActiveRun: vi.fn(),
  findRunById: vi.fn(),
  findStaleRuns: vi.fn(),
  markRunInterrupted: vi.fn()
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
