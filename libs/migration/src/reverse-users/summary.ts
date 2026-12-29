import { RUN_MODE } from "../run/run-lifecycle.js";
import { type ActiveRun, findActiveRun, findLatestRun, type MigrationRunRecord } from "../run/run-queries.js";
import { type DryRunTotals, findLatestDryRunTotals } from "../run/run-summary.js";
import { REVERSE_USER_MIGRATION_AREA } from "./area.js";

// Information only, with no one-hour rule (Decision U1): the figure comes from the latest finished dry run of all
// records, until a reverse migration starts after it. Loading the page never calls PIP.
export async function getReverseUserMigrationSummary(): Promise<ReverseUserMigrationSummary> {
  const [missingOrDifferent, lastMigration, latestRun, activeRun] = await Promise.all([
    findLatestDryRunTotals(REVERSE_USER_MIGRATION_AREA),
    findLatestRun(REVERSE_USER_MIGRATION_AREA, { modes: [RUN_MODE.MIGRATE] }),
    findLatestRun(REVERSE_USER_MIGRATION_AREA, { modes: [RUN_MODE.MIGRATE, RUN_MODE.DRY_RUN] }),
    findActiveRun()
  ]);

  return {
    missingOrDifferent,
    lastMigration: lastMigration
      ? { runId: lastMigration.runId, startedAt: lastMigration.startedAt, startedByEmail: lastMigration.startedByEmail, status: lastMigration.status }
      : undefined,
    latestRun: latestRun ?? undefined,
    activeRun
  };
}

export interface ReverseUserMigrationSummary {
  missingOrDifferent?: DryRunTotals;
  lastMigration?: { runId: string; startedAt: Date; startedByEmail: string; status: string };
  latestRun?: MigrationRunRecord;
  activeRun: ActiveRun | null;
}
