import { addTallies, type BatchResult, emptyTallies, type UserTallies } from "./batch-tally.js";
import { isThresholdExceeded } from "./failure-threshold.js";
import { PipUnavailableError } from "./pip-unavailable-error.js";
import { logRunFinished } from "./run-audit.js";
import { type AcquireResult, acquireRun, deriveFinalStatus, HEARTBEAT_INTERVAL_MS, RUN_MODE, STOP_REASON, type StopReason, trackRun } from "./run-lifecycle.js";
import {
  findRunById,
  finishRun,
  incrementTallies,
  type MigrationRunRecord,
  type NewRun,
  type RunOutcome,
  recordFailures,
  recordHeartbeat,
  recordRunUsers,
  setSourceTotals
} from "./run-queries.js";
import { RunStoppedError } from "./run-stopped-error.js";

// Takes the global lock and starts the run in this pod without awaiting it, so the request redirects straight away (PRG)
export async function startRun(newRun: NewRun, pipeline: RunPipeline<unknown>): Promise<AcquireResult> {
  const result = await acquireRun(newRun);
  if (result.kind === "acquired") {
    executeRun(result.runId, pipeline).catch((error) => console.error(`${pipeline.logLabel} run crashed: runId=${result.runId} error=${errorName(error)}`));
  }
  return result;
}

// The heartbeat, lost lock, tallies, threshold, stop and finish are the same for every area; the pipeline only reads
// the source and processes a batch. Independent of Express, so a cron job could run queued runs through it too.
// The signal lets a caller that owns the process (the scheduled job's SIGTERM) stop the run.
export async function executeRun<T>(runId: string, pipeline: RunPipeline<T>, signal?: AbortSignal): Promise<void> {
  const handle = trackRun(runId);
  // Once another pod has recovered this run as stale, its lock is gone and a second run may start, so stop writing
  let hasLostLock = false;
  const beat = async () => {
    if (!(await recordHeartbeat(runId))) hasLostLock = true;
  };
  const shouldStop = () => hasLostLock || handle.isStopRequested() || signal?.aborted === true;
  const heartbeat = setInterval(() => beat().catch(() => undefined), HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();

  let run: MigrationRunRecord | null = null;
  let totals = emptyTallies();
  let hasFailures = false;
  let stopReason: StopReason | undefined;

  try {
    run = await findRunById(runId);
    if (!run) throw new Error("Run could not be read");

    const isDryRun = run.mode !== RUN_MODE.MIGRATE;
    const prepared = await pipeline.prepare(run, { isDryRun, shouldStop });
    // Reading the source can outlast the stale-run window, so check the lock before writing anything
    await beat();
    if (shouldStop()) {
      stopReason = STOP_REASON.INTERRUPTED;
      return;
    }
    await setSourceTotals(runId, prepared.sourceTotals);

    let processedUsers = 0;
    const batches = prepared.batches[Symbol.asyncIterator]();
    let next = await batches.next();

    while (!next.done) {
      const batch = next.value;
      const result = await prepared.processBatch(batch);

      await incrementTallies(runId, result.tallies, result.skips);
      await recordFailures(runId, result.failures);
      await recordRunUsers(runId, result.users ?? []);
      totals = addTallies(totals, result.tallies);
      hasFailures = hasFailures || result.failures.length > 0;
      processedUsers += result.processed;

      if (result.stopReason) {
        stopReason = result.stopReason;
        break;
      }
      if (result.processed < batch.length) {
        stopReason = STOP_REASON.INTERRUPTED;
        break;
      }
      if (isThresholdExceeded({ processedUsers, failedUsers: totals.USER.failed, isDryRun })) {
        stopReason = STOP_REASON.THRESHOLD_EXCEEDED;
        break;
      }
      await beat();
      next = await batches.next();
      if (!next.done && shouldStop()) {
        stopReason = STOP_REASON.INTERRUPTED;
        break;
      }
      // Yield between batches so page requests on this pod are not starved
      await new Promise((resolve) => setImmediate(resolve));
    }
  } catch (error) {
    stopReason = toStopReason(error);
    console.error(`${pipeline.logLabel} run stopped: runId=${runId} reason=${stopReason} error=${errorName(error)}`);
  } finally {
    clearInterval(heartbeat);
    if (hasLostLock) console.error(`${pipeline.logLabel} run lost its lock and stopped: runId=${runId}`);
    await finish(runId, run, totals, deriveFinalStatus({ hasFailures, stopReason }), pipeline.logLabel);
    handle.release();
  }
}

// Also used by a pipeline that stops part-way through a batch, so the users it finished are still tallied
export function toStopReason(error: unknown): StopReason {
  if (error instanceof RunStoppedError) return error.stopReason;
  if (error instanceof PipUnavailableError) {
    return error.reason === "not-authorised"
      ? STOP_REASON.SOURCE_UNAUTHORISED
      : error.reason === "unexpected-response"
        ? STOP_REASON.UNEXPECTED_ERROR
        : STOP_REASON.SOURCE_UNAVAILABLE;
  }
  return STOP_REASON.UNEXPECTED_ERROR;
}

// Error messages can carry record values, so only the error's type is logged
export function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

async function finish(runId: string, run: MigrationRunRecord | null, totals: UserTallies, outcome: RunOutcome, logLabel: string): Promise<void> {
  try {
    const isFinishedHere = await finishRun(runId, outcome);
    if (isFinishedHere && run) {
      await logRunFinished(run, outcome, totals);
    }
    const summary = `runId=${runId} mode=${run?.mode} status=${outcome.status} reason=${outcome.failureReason ?? "none"} users=${JSON.stringify(totals.USER)} subscriptions=${JSON.stringify(totals.SUBSCRIPTION)}`;
    // Collected by Application Insights; holds no PII (#1483 Decision 3)
    if (outcome.status === "COMPLETED") console.info(`${logLabel} run finished: ${summary}`);
    else console.error(`${logLabel} run finished: ${summary}`);
  } catch (error) {
    console.error(`${logLabel} run could not be finished: runId=${runId} error=${errorName(error)}`);
  }
}

export interface RunPipeline<T> {
  // Prefixes every log line, e.g. "Migrate users"
  logLabel: string;
  // Reads what the run needs before its first batch. Throws PipUnavailableError when PIP cannot be reached, or
  // RunStoppedError when the run must not start.
  prepare(run: MigrationRunRecord, control: RunControl): Promise<PreparedRun<T>>;
}

export interface RunControl {
  isDryRun: boolean;
  // True once SIGTERM arrives or the run loses its lock; checked before every write
  shouldStop: () => boolean;
}

export interface PreparedRun<T> {
  sourceTotals: Record<string, number>;
  batches: AsyncIterable<T[]>;
  // processed below the batch length means the batch stopped early; a stopReason ends the run after it is tallied
  processBatch(batch: T[]): Promise<PipelineBatchResult>;
}

export interface PipelineBatchResult extends BatchResult {
  stopReason?: StopReason;
}
