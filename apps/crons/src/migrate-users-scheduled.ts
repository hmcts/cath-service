import { RUN_STATUS, runScheduledUserMigration, type ScheduledRunResult, stopActiveMigrationRuns } from "@hmcts/migration";
import { prisma } from "@hmcts/postgres-prisma";

// #1493: the daily job that migrates users and subscriptions new in OG CaTH since the last successful run.
// Switched on and off in Flux (the environment's kustomization, or job.suspend: true in the release values), not in code.
export default async function migrateUsersScheduled(): Promise<void> {
  // On pod eviction the runner finishes its current user, marks the run interrupted and releases the lock
  // stopActiveMigrationRuns only reaches a run once it is tracked; the abort covers a SIGTERM before that, at any point
  const controller = new AbortController();
  const stop = () => {
    controller.abort();
    void stopActiveMigrationRuns();
  };
  process.once("SIGTERM", stop);

  try {
    const result = await runScheduledUserMigration(new Date(), controller.signal);
    logResult(result);

    if (result.kind === "no-watermark") {
      throw new Error("Scheduled user migration refused: a manual All users migration must complete first");
    }
    if (result.kind === "finished" && result.status === RUN_STATUS.FAILED) {
      throw new Error(`Scheduled user migration failed: ${result.failureReason ?? "unknown"}`);
    }
  } finally {
    process.off("SIGTERM", stop);
    await prisma.$disconnect();
  }
}

// Collected by Application Insights; IDs, statuses and counts only, never an email or name
function logResult(result: ScheduledRunResult): void {
  if (result.kind === "no-watermark") {
    console.error("Scheduled user migration refused: no completed All users migration or scheduled run to start from");
    return;
  }
  if (result.kind === "stopped-before-start") {
    console.warn("Scheduled user migration not started: the pod was asked to stop first");
    return;
  }
  if (result.kind === "already-running") {
    console.warn(`Scheduled user migration skipped: a migration is already in progress (runId=${result.activeRunId ?? "unknown"})`);
    return;
  }

  const summary = `runId=${result.runId} status=${result.status} reason=${result.failureReason ?? "none"} users=${JSON.stringify(result.tallies.USER ?? {})} subscriptions=${JSON.stringify(result.tallies.SUBSCRIPTION ?? {})}`;
  if (result.status === RUN_STATUS.COMPLETED) console.info(`Scheduled user migration finished: ${summary}`);
  else if (result.status === RUN_STATUS.COMPLETED_WITH_ERRORS) console.warn(`Scheduled user migration finished: ${summary}`);
  else console.error(`Scheduled user migration finished: ${summary}`);
}
