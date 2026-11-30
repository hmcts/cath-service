import { prisma } from "@hmcts/postgres-prisma";
import { RUN_MODE, RUN_STATUS } from "../run/run-lifecycle.js";
import { type ActiveRun, findActiveRun, findLatestRun, type MigrationRunRecord } from "../run/run-queries.js";
import { RECORD_TYPE } from "./mapping.js";
import { USER_MIGRATION_AREA } from "./user-migration.js";

const ALL_MODES = [RUN_MODE.MIGRATE, RUN_MODE.DRY_RUN, RUN_MODE.CHECK];

// OG CaTH counts come from the latest all-users run or check, so loading the page never calls PIP (and still works
// when PIP is down). AI CaTH counts are live.
export async function getUserMigrationSummary(): Promise<UserMigrationSummary> {
  const [aiUsers, aiSubscriptions, latestAllUsers, latestCheck, lastMigration, latestRun, activeRun] = await Promise.all([
    prisma.user.count(),
    prisma.subscription.count(),
    findLatestRun(USER_MIGRATION_AREA, { modes: ALL_MODES, scope: "ALL", hasSourceTotals: true }),
    findLatestRun(USER_MIGRATION_AREA, { modes: [RUN_MODE.CHECK], status: [RUN_STATUS.COMPLETED] }),
    findLatestRun(USER_MIGRATION_AREA, { modes: [RUN_MODE.MIGRATE] }),
    findLatestRun(USER_MIGRATION_AREA, { modes: [RUN_MODE.MIGRATE, RUN_MODE.DRY_RUN] }),
    findActiveRun()
  ]);

  return {
    aiCath: { users: aiUsers, subscriptions: aiSubscriptions },
    ogCath: latestAllUsers ? { ...sourceTotals(latestAllUsers), asAt: latestAllUsers.startedAt } : undefined,
    newData: latestCheck ? { ...migratedTotals(latestCheck), asAt: latestCheck.startedAt, checkedByEmail: latestCheck.startedByEmail } : undefined,
    lastMigration: lastMigration
      ? { runId: lastMigration.runId, startedAt: lastMigration.startedAt, startedByEmail: lastMigration.startedByEmail, status: lastMigration.status }
      : undefined,
    latestRun: latestRun ?? undefined,
    activeRun
  };
}

function sourceTotals(run: MigrationRunRecord) {
  const tally = (recordType: string) => run.tallies.find((entry) => entry.recordType === recordType)?.sourceTotal ?? 0;
  return { users: tally(RECORD_TYPE.USER), subscriptions: tally(RECORD_TYPE.SUBSCRIPTION) };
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
  newData?: Counts & { asAt: Date; checkedByEmail: string };
  lastMigration?: { runId: string; startedAt: Date; startedByEmail: string; status: string };
  latestRun?: MigrationRunRecord;
  activeRun: ActiveRun | null;
}
