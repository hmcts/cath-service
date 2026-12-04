import { en } from "../locales/en.js";
import { USER_RECORD_TYPES } from "../run/batch-tally.js";
import type { MigrationLocale } from "../run/failure-csv.js";
import type { MigrationArea } from "../run/migration-area.js";
import type { MigrationRunRecord } from "../run/run-queries.js";
import { buildAreaFailureCsv, findRecentAreaRuns, getAreaRunReport, type MigrationRunReport, type RunView, toAreaRunView } from "../run/run-report.js";
import { SKIP_REASON } from "./mapping.js";
import { parseUserMigrationOptions } from "./options-validation.js";
import { USER_MIGRATION_AREA } from "./user-migration.js";

export const USERS_AREA: MigrationArea = {
  code: USER_MIGRATION_AREA,
  recordTypes: USER_RECORD_TYPES,
  failureReasonOrder: Object.keys(en.failureReasons),
  skipReasonOrder: Object.values(SKIP_REASON),
  labels: (t) => ({ failureReasons: t.failureReasons, skipReasons: t.skipReasons, userIdHeading: t.csvHeadings.ogUserId }),
  describeOptions: (options, t) => describeUserMigrationOptions(options, t)
};

export async function findRecentUserRuns(): Promise<MigrationRunRecord[]> {
  return findRecentAreaRuns(USERS_AREA);
}

export async function getUserMigrationRun(
  runId: string,
  requested: { reason?: string; page: number },
  pageSize: number,
  t: MigrationLocale
): Promise<MigrationRunReport | undefined> {
  return getAreaRunReport(USERS_AREA, runId, requested, pageSize, t);
}

export async function buildUserMigrationFailureCsv(runId: string, t: MigrationLocale, reason?: string): Promise<string | undefined> {
  return buildAreaFailureCsv(USERS_AREA, runId, t, reason);
}

export function toUserRunView(run: MigrationRunRecord, t: MigrationLocale): RunView {
  return toAreaRunView(USERS_AREA, run, t);
}

export function describeUserMigrationOptions(value: unknown, t: MigrationLocale): string {
  const options = parseUserMigrationOptions(value);
  if (!options) return "";
  if (options.scope === "DATE_RANGE")
    return `${t.scopes.DATE_RANGE}: ${t.dateRange(t.formatDate(options.lastSignedInFrom), t.formatDate(options.lastSignedInTo))}`;
  if (options.scope === "INDIVIDUAL") return `${t.scopes.INDIVIDUAL}: ${options.query}`;
  return t.scopes.ALL;
}
