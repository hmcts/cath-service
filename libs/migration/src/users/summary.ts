import { prisma } from "@hmcts/postgres-prisma";
import { RUN_MODE, RUN_STATUS } from "../run/run-lifecycle.js";
import { type ActiveRun, findActiveRun, findLatestRun, type MigrationRunRecord } from "../run/run-queries.js";
import { RECORD_TYPE } from "./mapping.js";
import { USER_MIGRATION_AREA } from "./user-migration.js";

const ALL_MODES = [RUN_MODE.MIGRATE, RUN_MODE.DRY_RUN];
// A dry run that failed stopped part way, so its counts cover only some of OG CaTH
const DRY_RUN_FINISHED_STATUSES = [RUN_STATUS.COMPLETED, RUN_STATUS.COMPLETED_WITH_ERRORS];

// OG CaTH counts come from the latest all-users run, so loading the page never calls PIP (and still works when PIP
// is down). AI CaTH counts are live.
export async function getUserMigrationSummary(): Promise<UserMigrationSummary> {
  const [aiUsers, aiSubscriptions, latestAllUsers, latestAllUsersDryRun, lastMigration, latestRun, activeRun] = await Promise.all([
    prisma.user.count(),
    prisma.subscription.count(),
    findLatestRun(USER_MIGRATION_AREA, { modes: ALL_MODES, scope: "ALL", hasSourceTotals: true }),
    findLatestRun(USER_MIGRATION_AREA, { modes: [RUN_MODE.DRY_RUN], status: DRY_RUN_FINISHED_STATUSES, scope: "ALL" }),
    findLatestRun(USER_MIGRATION_AREA, { modes: [RUN_MODE.MIGRATE] }),
    findLatestRun(USER_MIGRATION_AREA, { modes: ALL_MODES }),
    findActiveRun()
  ]);

  return {
    aiCath: { users: aiUsers, subscriptions: aiSubscriptions },
    ogCath: latestAllUsers ? { ...sourceTotals(latestAllUsers), asAt: latestAllUsers.startedAt } : undefined,
    wouldMigrate: toWouldMigrate(latestAllUsersDryRun, lastMigration),
    lastMigration: lastMigration
      ? {
          runId: lastMigration.runId,
          startedAt: lastMigration.startedAt,
          triggerType: lastMigration.triggerType,
          startedByEmail: lastMigration.startedByEmail,
          status: lastMigration.status
        }
      : undefined,
    latestRun: latestRun ?? undefined,
    activeRun
  };
}

function sourceTotals(run: MigrationRunRecord) {
  const tally = (recordType: string) => run.tallies.find((entry) => entry.recordType === recordType)?.sourceTotal ?? 0;
  return { users: tally(RECORD_TYPE.USER), subscriptions: tally(RECORD_TYPE.SUBSCRIPTION) };
}

// Any migration since the dry run has changed AI CaTH, so the dry run's figure is out of date. Only one run holds
// the lock at a time, so a migration started after the dry run has finished after it, or is still running.
function toWouldMigrate(dryRun: MigrationRunRecord | null, lastMigration: MigrationRunRecord | null) {
  if (!dryRun) return undefined;
  if (lastMigration && lastMigration.startedAt > dryRun.startedAt) return undefined;
  return { ...migratedTotals(dryRun), asAt: dryRun.startedAt, startedByEmail: dryRun.startedByEmail };
}

function migratedTotals(run: MigrationRunRecord) {
  const tally = (recordType: string) => run.tallies.find((entry) => entry.recordType === recordType)?.migrated ?? 0;
  return { users: tally(RECORD_TYPE.USER), subscriptions: tally(RECORD_TYPE.SUBSCRIPTION) };
}

interface Counts {
  users: number;
  subscriptions: number;
}

export interface UserMigrationSummary {
  aiCath: Counts;
  ogCath?: Counts & { asAt: Date };
  wouldMigrate?: Counts & { asAt: Date; startedByEmail: string | null };
  lastMigration?: { runId: string; startedAt: Date; triggerType: string; startedByEmail: string | null; status: string };
  latestRun?: MigrationRunRecord;
  activeRun: ActiveRun | null;
}
