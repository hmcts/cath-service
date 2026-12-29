import { logRunFinished } from "./run-audit.js";
import {
  type ActiveRun,
  createRun,
  findActiveRun,
  findRunById,
  findStaleRuns,
  finishRun,
  markRunInterrupted,
  type NewRun,
  type RunActor,
  type RunOutcome,
  recordHeartbeat
} from "./run-queries.js";
import { isUniqueViolation } from "./unique-violation.js";

export const RUN_STATUS = {
  IN_PROGRESS: "IN_PROGRESS",
  COMPLETED: "COMPLETED",
  COMPLETED_WITH_ERRORS: "COMPLETED_WITH_ERRORS",
  FAILED: "FAILED"
} as const;

export const RUN_MODE = {
  MIGRATE: "MIGRATE",
  DRY_RUN: "DRY_RUN"
} as const;

export const STOP_REASON = {
  SOURCE_UNAVAILABLE: "SOURCE_UNAVAILABLE",
  SOURCE_UNAUTHORISED: "SOURCE_UNAUTHORISED",
  THRESHOLD_EXCEEDED: "THRESHOLD_EXCEEDED",
  INTERRUPTED: "INTERRUPTED",
  UNEXPECTED_ERROR: "UNEXPECTED_ERROR",
  // Reverse users (#1492): a PI_AAD create needs the admin who started the run to be an OG CaTH admin
  REQUESTER_NOT_OG_ADMIN: "REQUESTER_NOT_OG_ADMIN"
} as const;

export const HEARTBEAT_INTERVAL_MS = 30_000;
const STALE_AFTER_MS = 2 * 60_000;
const STOP_TIMEOUT_MS = 25_000;

const activeRuns = new Map<string, ActiveRunHandle>();

// The global active_lock lets only one run of any area hold the lock at a time, across every pod
export async function acquireRun(run: NewRun): Promise<AcquireResult> {
  await recoverStaleRuns();
  try {
    return { kind: "acquired", runId: await createRun(run) };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return { kind: "already-running", activeRun: await findActiveRun() };
  }
}

// For a migration that finishes inside one request (Locations). It holds the same lock as the background runs, so
// no two migrations of any area overlap, and beats while the work runs so another pod does not recover it as stale.
// A failed release is only logged: the heartbeat has stopped, so stale-run recovery releases the lock later.
export async function withMigrationLock<T>(run: NewRun, work: () => Promise<LockedWork<T>>): Promise<LockedResult<T>> {
  const acquired = await acquireRun(run);
  if (acquired.kind === "already-running") return acquired;

  const { runId } = acquired;
  const heartbeat = setInterval(() => recordHeartbeat(runId).catch(() => undefined), HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();
  let outcome: RunOutcome = { status: RUN_STATUS.FAILED, failureReason: STOP_REASON.UNEXPECTED_ERROR };

  try {
    const result = await work();
    outcome = result.outcome;
    return { kind: "acquired", runId, value: result.value };
  } finally {
    clearInterval(heartbeat);
    await finishRun(runId, outcome).catch(() => console.error(`Migration lock could not be released: runId=${runId}`));
  }
}

// A pod that dies mid-run stops its heartbeat; the next page load or start fails the run and releases the lock
export async function recoverStaleRuns(now = new Date()): Promise<number> {
  const heartbeatBefore = new Date(now.getTime() - STALE_AFTER_MS);
  const staleRuns = await findStaleRuns(heartbeatBefore);
  let recovered = 0;

  for (const { runId } of staleRuns) {
    if (!(await markRunInterrupted(runId, heartbeatBefore))) continue;
    recovered++;
    const run = await findRunById(runId);
    if (run) {
      await logRunFinished(
        run,
        { status: RUN_STATUS.FAILED, failureReason: STOP_REASON.INTERRUPTED },
        Object.fromEntries(run.tallies.map((tally) => [tally.recordType, tally]))
      );
    }
    console.error(`Migration run recovered after its heartbeat stopped: runId=${runId}`);
  }

  return recovered;
}

// The admin is stored on the run, because the completion audit entry is written outside their request
export function toRunActor(user: { id: string; email: string; role?: string; provenance?: string }): RunActor {
  return { userId: user.id, email: user.email, role: user.role ?? "SYSTEM_ADMIN", provenance: user.provenance ?? "SSO" };
}

export function deriveFinalStatus({ hasFailures, stopReason }: { hasFailures: boolean; stopReason?: StopReason }): RunOutcome {
  if (stopReason) return { status: RUN_STATUS.FAILED, failureReason: stopReason };
  return { status: hasFailures ? RUN_STATUS.COMPLETED_WITH_ERRORS : RUN_STATUS.COMPLETED };
}

export function trackRun(runId: string): RunHandle {
  let release: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    release = resolve;
  });
  const handle: ActiveRunHandle = { isStopRequested: false, finished };
  activeRuns.set(runId, handle);

  return {
    isStopRequested: () => handle.isStopRequested,
    release: () => {
      activeRuns.delete(runId);
      release();
    }
  };
}

// Called on SIGTERM/SIGINT: each runner finishes its current user, marks its run interrupted and releases the lock
export async function stopActiveMigrationRuns(timeoutMs = STOP_TIMEOUT_MS): Promise<void> {
  const handles = [...activeRuns.values()];
  if (handles.length === 0) return;

  for (const handle of handles) {
    handle.isStopRequested = true;
  }

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  await Promise.race([Promise.all(handles.map((handle) => handle.finished)), timeout]);
  clearTimeout(timer);
}

export type RunStatus = (typeof RUN_STATUS)[keyof typeof RUN_STATUS];
export type RunMode = (typeof RUN_MODE)[keyof typeof RUN_MODE];
export type StopReason = (typeof STOP_REASON)[keyof typeof STOP_REASON];

export type AcquireResult = { kind: "acquired"; runId: string } | { kind: "already-running"; activeRun: ActiveRun | null };

export interface LockedWork<T> {
  value: T;
  outcome: RunOutcome;
}

export type LockedResult<T> = { kind: "acquired"; runId: string; value: T } | { kind: "already-running"; activeRun: ActiveRun | null };

export interface RunHandle {
  isStopRequested: () => boolean;
  release: () => void;
}

interface ActiveRunHandle {
  isStopRequested: boolean;
  finished: Promise<void>;
}
