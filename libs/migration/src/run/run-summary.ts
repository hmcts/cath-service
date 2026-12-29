import { RECORD_TYPE } from "./batch-tally.js";
import { RUN_MODE, RUN_STATUS } from "./run-lifecycle.js";
import { findLatestRun, type MigrationRunRecord } from "./run-queries.js";

// A dry run that failed stopped part way, so its counts cover only some of the source
const DRY_RUN_FINISHED_STATUSES = [RUN_STATUS.COMPLETED, RUN_STATUS.COMPLETED_WITH_ERRORS];

// The would-migrate figure of the latest finished dry run of all records. Any migration of the same area since then
// has changed the target, so the figure is out of date. Only one run holds the lock at a time, so a migration started
// after the dry run has finished after it, or is still running. A migration of another area does not count.
export async function findLatestDryRunTotals(areaCode: string): Promise<DryRunTotals | undefined> {
  const [dryRun, lastMigration] = await Promise.all([
    findLatestRun(areaCode, { modes: [RUN_MODE.DRY_RUN], status: DRY_RUN_FINISHED_STATUSES, scope: "ALL" }),
    findLatestRun(areaCode, { modes: [RUN_MODE.MIGRATE] })
  ]);
  if (!dryRun) return undefined;
  if (lastMigration && lastMigration.startedAt > dryRun.startedAt) return undefined;
  return { ...migratedTotals(dryRun), asAt: dryRun.startedAt, startedByEmail: dryRun.startedByEmail };
}

function migratedTotals(run: MigrationRunRecord) {
  const tally = (recordType: string) => run.tallies.find((entry) => entry.recordType === recordType)?.migrated ?? 0;
  return { users: tally(RECORD_TYPE.USER), subscriptions: tally(RECORD_TYPE.SUBSCRIPTION) };
}

export interface DryRunTotals {
  users: number;
  subscriptions: number;
  asAt: Date;
  startedByEmail: string;
}
