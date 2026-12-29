import { prisma } from "@hmcts/postgres-prisma";
import { RECORD_TYPE } from "../run/batch-tally.js";
import { RUN_MODE } from "../run/run-lifecycle.js";
import { type ActiveRun, findActiveRun, findLatestRun, type MigrationRunRecord } from "../run/run-queries.js";
import { findLatestDryRunTotals } from "../run/run-summary.js";
import { USER_MIGRATION_AREA } from "./user-migration.js";

const ALL_MODES = [RUN_MODE.MIGRATE, RUN_MODE.DRY_RUN];

// OG CaTH counts come from the latest all-users run, so loading the page never calls PIP (and still works when PIP
// is down). AI CaTH counts are live.
export async function getUserMigrationSummary(): Promise<UserMigrationSummary> {
  const [aiUsers, aiSubscriptions, latestAllUsers, wouldMigrate, lastMigration, latestRun, activeRun] = await Promise.all([
    prisma.user.count(),
    prisma.subscription.count(),
    findLatestRun(USER_MIGRATION_AREA, { modes: ALL_MODES, scope: "ALL", hasSourceTotals: true }),
    findLatestDryRunTotals(USER_MIGRATION_AREA),
    findLatestRun(USER_MIGRATION_AREA, { modes: [RUN_MODE.MIGRATE] }),
    findLatestRun(USER_MIGRATION_AREA, { modes: ALL_MODES }),
    findActiveRun()
  ]);

  return {
    aiCath: { users: aiUsers, subscriptions: aiSubscriptions },
    ogCath: latestAllUsers ? { ...sourceTotals(latestAllUsers), asAt: latestAllUsers.startedAt } : undefined,
    wouldMigrate,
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
