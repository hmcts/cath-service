import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyCounts } from "./batch-tally.js";
import { PipUnavailableError } from "./pip-unavailable-error.js";
import { logRunFinished } from "./run-audit.js";
import { executeRun, type PipelineBatchResult, type RunPipeline, startRun, toStopReason } from "./run-executor.js";
import { acquireRun, stopActiveMigrationRuns } from "./run-lifecycle.js";
import { findRunById, finishRun, incrementTallies, recordFailures, recordHeartbeat, recordRunUsers, setSourceTotals } from "./run-queries.js";
import { RunStoppedError } from "./run-stopped-error.js";

vi.mock("./run-queries.js", () => ({
  findRunById: vi.fn(),
  finishRun: vi.fn(),
  incrementTallies: vi.fn(),
  recordFailures: vi.fn(),
  recordHeartbeat: vi.fn(async () => true),
  recordRunUsers: vi.fn(),
  setSourceTotals: vi.fn()
}));

vi.mock("./run-lifecycle.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./run-lifecycle.js")>()),
  acquireRun: vi.fn()
}));

vi.mock("./run-audit.js", () => ({ logRunFinished: vi.fn() }));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const ACTOR = { userId: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };

function givenRun(mode = "MIGRATE") {
  vi.mocked(findRunById).mockResolvedValue({ runId: RUN_ID, area: "REVERSE_USERS", mode, options: { scope: "ALL" }, tallies: [] } as never);
}

// Each record is one user; "fail" records fail, the rest migrate
function migrated(processed: number, failed = 0): PipelineBatchResult {
  const counts = emptyCounts();
  return {
    ...counts,
    tallies: { ...counts.tallies, USER: { migrated: processed - failed, skipped: 0, failed } },
    failures: Array.from({ length: failed }, (_, index) => ({ recordType: "USER", sourceId: `user-${index}`, reason: "REJECTED_BY_OG_CATH" })),
    processed
  };
}

function pipelineOf(batches: string[][], processBatch: (batch: string[]) => Promise<PipelineBatchResult>): RunPipeline<string> {
  return {
    logLabel: "Reverse migrate users",
    prepare: vi.fn(async () => ({
      sourceTotals: { USER: batches.flat().length, SUBSCRIPTION: 0 },
      batches: (async function* () {
        yield* batches;
      })(),
      processBatch
    }))
  };
}

function finishedWith() {
  return vi.mocked(finishRun).mock.calls[0][1];
}

describe("executeRun", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.mocked(finishRun).mockResolvedValue(true);
    vi.mocked(recordHeartbeat).mockResolvedValue(true);
    givenRun();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should set the source totals, tally every batch and complete", async () => {
    // Arrange
    const pipeline = pipelineOf([["a", "b"], ["c"]], async (batch) => migrated(batch.length));

    // Act
    await executeRun(RUN_ID, pipeline);

    // Assert
    expect(pipeline.prepare).toHaveBeenCalledWith(expect.objectContaining({ runId: RUN_ID }), { isDryRun: false, shouldStop: expect.any(Function) });
    expect(setSourceTotals).toHaveBeenCalledWith(RUN_ID, { USER: 3, SUBSCRIPTION: 0 });
    expect(incrementTallies).toHaveBeenCalledTimes(2);
    expect(finishedWith()).toEqual({ status: "COMPLETED" });
    expect(logRunFinished).toHaveBeenCalledWith(
      expect.objectContaining({ runId: RUN_ID }),
      { status: "COMPLETED" },
      expect.objectContaining({ USER: { migrated: 3, skipped: 0, failed: 0 } })
    );
  });

  it("should record the users a batch reports, and none for a batch that reports no users", async () => {
    // Arrange
    const user = { ogUserId: "og-1", outcome: "NEW" } as never;
    const pipeline = pipelineOf([["a"], ["b"]], async (batch) => (batch[0] === "a" ? { ...migrated(1), users: [user] } : migrated(1)));

    // Act
    await executeRun(RUN_ID, pipeline);

    // Assert
    expect(recordRunUsers).toHaveBeenNthCalledWith(1, RUN_ID, [user]);
    expect(recordRunUsers).toHaveBeenNthCalledWith(2, RUN_ID, []);
  });

  it("should tell the pipeline a dry run is a dry run", async () => {
    // Arrange
    givenRun("DRY_RUN");
    const pipeline = pipelineOf([], async () => migrated(0));

    // Act
    await executeRun(RUN_ID, pipeline);

    // Assert
    expect(pipeline.prepare).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ isDryRun: true }));
    expect(finishedWith()).toEqual({ status: "COMPLETED" });
  });

  it("should complete with errors when a batch recorded failures", async () => {
    // Arrange
    const pipeline = pipelineOf([["a", "b"]], async () => migrated(2, 1));

    // Act
    await executeRun(RUN_ID, pipeline);

    // Assert
    expect(recordFailures).toHaveBeenCalledWith(RUN_ID, [expect.objectContaining({ reason: "REJECTED_BY_OG_CATH" })]);
    expect(finishedWith()).toEqual({ status: "COMPLETED_WITH_ERRORS" });
  });

  it.each(["SOURCE_UNAVAILABLE", "SOURCE_UNAUTHORISED"] as const)(
    "should tally the partial batch, then stop with the %s a batch returned, reading no further batch",
    async (stopReason) => {
      // Arrange
      const processBatch = vi.fn(async () => ({ ...migrated(1), stopReason }));
      const pipeline = pipelineOf([["a", "b"], ["c"]], processBatch);

      // Act
      await executeRun(RUN_ID, pipeline);

      // Assert
      expect(processBatch).toHaveBeenCalledTimes(1);
      expect(incrementTallies).toHaveBeenCalledTimes(1);
      expect(finishedWith()).toEqual({ status: "FAILED", failureReason: stopReason });
    }
  );

  it("should stop as INTERRUPTED when a batch processed fewer records than it holds", async () => {
    // Arrange
    const pipeline = pipelineOf([["a", "b"], ["c"]], async () => migrated(1));

    // Act
    await executeRun(RUN_ID, pipeline);

    // Assert
    expect(incrementTallies).toHaveBeenCalledTimes(1);
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "INTERRUPTED" });
  });

  it("should stop with THRESHOLD_EXCEEDED once too many users fail in a migration", async () => {
    // Arrange
    const batch = Array.from({ length: 100 }, (_, index) => `user-${index}`);
    const pipeline = pipelineOf([batch, batch], async (records) => migrated(records.length, 20));

    // Act
    await executeRun(RUN_ID, pipeline);

    // Assert
    expect(incrementTallies).toHaveBeenCalledTimes(1);
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "THRESHOLD_EXCEEDED" });
  });

  it("should stop as INTERRUPTED and set no totals when the lock was lost while preparing", async () => {
    // Arrange
    vi.mocked(recordHeartbeat).mockResolvedValueOnce(false);
    const processBatch = vi.fn(async () => migrated(1));

    // Act
    await executeRun(RUN_ID, pipelineOf([["a"]], processBatch));

    // Assert
    expect(setSourceTotals).not.toHaveBeenCalled();
    expect(processBatch).not.toHaveBeenCalled();
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "INTERRUPTED" });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain(`Reverse migrate users run lost its lock and stopped: runId=${RUN_ID}`);
  });

  it("should stop before the next batch when asked to stop during a batch", async () => {
    // Arrange
    let stopping: Promise<void> | undefined;
    const processBatch = vi.fn(async (batch: string[]) => {
      stopping = stopActiveMigrationRuns();
      return migrated(batch.length);
    });

    // Act
    await executeRun(RUN_ID, pipelineOf([["a"], ["b"]], processBatch));
    await stopping;

    // Assert
    expect(processBatch).toHaveBeenCalledTimes(1);
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "INTERRUPTED" });
  });

  it("should complete a run asked to stop during its last batch", async () => {
    // Arrange
    let stopping: Promise<void> | undefined;
    const processBatch = vi.fn(async (batch: string[]) => {
      stopping = stopActiveMigrationRuns();
      return migrated(batch.length);
    });

    // Act
    await executeRun(RUN_ID, pipelineOf([["a"]], processBatch));
    await stopping;

    // Assert
    expect(finishedWith()).toEqual({ status: "COMPLETED" });
  });

  it("should fail with the stop reason of an error thrown while preparing, and log only its type", async () => {
    // Arrange
    const pipeline: RunPipeline<string> = {
      logLabel: "Reverse migrate users",
      prepare: async () => {
        throw new PipUnavailableError("not-authorised");
      }
    };

    // Act
    await executeRun(RUN_ID, pipeline);

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "SOURCE_UNAUTHORISED" });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain("reason=SOURCE_UNAUTHORISED error=PipUnavailableError");
  });

  it("should fail with the stop reason a pipeline names with RunStoppedError, setting no totals", async () => {
    // Arrange
    const pipeline: RunPipeline<string> = {
      logLabel: "Reverse migrate users",
      prepare: async () => {
        throw new RunStoppedError("REQUESTER_NOT_OG_ADMIN");
      }
    };

    // Act
    await executeRun(RUN_ID, pipeline);

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "REQUESTER_NOT_OG_ADMIN" });
    expect(setSourceTotals).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain("reason=REQUESTER_NOT_OG_ADMIN error=RunStoppedError");
  });

  it.each([
    { error: new RunStoppedError("REQUESTER_NOT_OG_ADMIN"), stop: "REQUESTER_NOT_OG_ADMIN" },
    { error: new PipUnavailableError("not-authorised"), stop: "SOURCE_UNAUTHORISED" },
    { error: new PipUnavailableError("unexpected-response"), stop: "UNEXPECTED_ERROR" },
    { error: new PipUnavailableError("unreachable"), stop: "SOURCE_UNAVAILABLE" },
    { error: new PipUnavailableError("not-configured"), stop: "SOURCE_UNAVAILABLE" },
    { error: new Error("boom"), stop: "UNEXPECTED_ERROR" }
  ])("should map $error.name to the stop reason $stop", ({ error, stop }) => {
    expect(toStopReason(error)).toBe(stop);
  });

  it("should fail unexpectedly when the run cannot be read", async () => {
    // Arrange
    vi.mocked(findRunById).mockResolvedValue(null);

    // Act
    await executeRun(
      RUN_ID,
      pipelineOf([], async () => migrated(0))
    );

    // Assert
    expect(finishedWith()).toEqual({ status: "FAILED", failureReason: "UNEXPECTED_ERROR" });
    expect(logRunFinished).not.toHaveBeenCalled();
  });

  it("should not write a completion audit when the run was finished elsewhere", async () => {
    // Arrange
    vi.mocked(finishRun).mockResolvedValue(false);

    // Act
    await executeRun(
      RUN_ID,
      pipelineOf([["a"]], async () => migrated(1))
    );

    // Assert
    expect(logRunFinished).not.toHaveBeenCalled();
  });
});

describe("startRun", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.mocked(finishRun).mockResolvedValue(true);
  });

  it("should take the lock and start the pipeline without waiting", async () => {
    // Arrange
    vi.mocked(acquireRun).mockResolvedValue({ kind: "acquired", runId: RUN_ID });
    givenRun();
    const newRun = { area: "REVERSE_USERS", mode: "DRY_RUN", options: { scope: "ALL" }, recordTypes: ["USER", "SUBSCRIPTION"], actor: ACTOR };

    // Act
    const result = await startRun(newRun, pipelineOf([], async () => migrated(0)) as RunPipeline<unknown>);

    // Assert
    expect(result).toEqual({ kind: "acquired", runId: RUN_ID });
    expect(acquireRun).toHaveBeenCalledWith(newRun);
    await vi.waitFor(() => expect(finishRun).toHaveBeenCalled());
  });

  it("should start nothing when another run holds the lock", async () => {
    // Arrange
    vi.mocked(acquireRun).mockResolvedValue({ kind: "already-running", activeRun: null });
    const pipeline = pipelineOf([], async () => migrated(0));

    // Act
    const result = await startRun({ area: "REVERSE_USERS", mode: "MIGRATE", options: {}, recordTypes: [], actor: ACTOR }, pipeline as RunPipeline<unknown>);

    // Assert
    expect(result.kind).toBe("already-running");
    expect(pipeline.prepare).not.toHaveBeenCalled();
  });
});
