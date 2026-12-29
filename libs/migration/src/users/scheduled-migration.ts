import { USER_RECORD_TYPES } from "../run/batch-tally.js";
import { logScheduledRunStarted } from "../run/run-audit.js";
import { acquireRun, RUN_MODE, RUN_STATUS, RUN_TRIGGER, STOP_REASON } from "../run/run-lifecycle.js";
import { findLastSuccessfulRunStart, findRunById, type TallyCounts } from "../run/run-queries.js";
import { buildScheduledOptions } from "./scheduled-window.js";
import { runUserMigration, USER_MIGRATION_AREA } from "./user-migration.js";

const FINISHED_STATUSES = [RUN_STATUS.COMPLETED, RUN_STATUS.COMPLETED_WITH_ERRORS, RUN_STATUS.FAILED] as const;

// The daily crons job (#1493): migrates the users and subscriptions new in OG CaTH since the last successful run,
// through the same runner, checks and run history as a migration started on Migration > Users
export async function runScheduledUserMigration(now = new Date(), signal?: AbortSignal): Promise<ScheduledRunResult> {
  // With no successful run to start from, the window would be everything: a manual All users migration must come first
  const watermark = await findLastSuccessfulRunStart(USER_MIGRATION_AREA);
  if (!watermark) return { kind: "no-watermark" };

  // Stopping here takes no lock and writes no run; once the run exists, runUserMigration checks the same signal
  if (signal?.aborted) return { kind: "stopped-before-start" };

  const options = buildScheduledOptions(watermark, now);
  const acquired = await acquireRun({
    area: USER_MIGRATION_AREA,
    mode: RUN_MODE.MIGRATE,
    options,
    recordTypes: USER_RECORD_TYPES,
    actor: null,
    triggerType: RUN_TRIGGER.SCHEDULED
  });
  if (acquired.kind === "already-running") return { kind: "already-running", activeRunId: acquired.activeRun?.runId };

  await logScheduledRunStarted(acquired.runId, RUN_MODE.MIGRATE, options);
  // Never throws: it always finishes the run row, so its outcome is read back from there
  await runUserMigration(acquired.runId, signal);

  const run = await findRunById(acquired.runId);
  if (!run) return { kind: "finished", runId: acquired.runId, status: RUN_STATUS.FAILED, tallies: {} };

  const status = toFinishedStatus(run.status);
  return {
    kind: "finished",
    runId: run.runId,
    status,
    failureReason: run.failureReason ?? (status === run.status ? undefined : STOP_REASON.UNEXPECTED_ERROR),
    tallies: Object.fromEntries(run.tallies.map(({ recordType, migrated, skipped, failed }) => [recordType, { migrated, skipped, failed }]))
  };
}

// A run the runner could not finish is still IN_PROGRESS here; anything but a finished status fails the Job loudly
function toFinishedStatus(status: string): FinishedStatus {
  return FINISHED_STATUSES.find((finished) => finished === status) ?? RUN_STATUS.FAILED;
}

type FinishedStatus = (typeof FINISHED_STATUSES)[number];

export type ScheduledRunResult =
  | { kind: "no-watermark" }
  | { kind: "stopped-before-start" }
  | { kind: "already-running"; activeRunId?: string }
  | { kind: "finished"; runId: string; status: FinishedStatus; failureReason?: string; tallies: Record<string, TallyCounts> };
