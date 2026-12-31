import { en } from "../locales/en.js";
import { USER_RECORD_TYPES } from "../run/batch-tally.js";
import type { MigrationLocale } from "../run/failure-csv.js";
import type { MigrationArea } from "../run/migration-area.js";
import { RUN_MODE, RUN_STATUS } from "../run/run-lifecycle.js";
import { countRunUsers, findRunUsers, type MigrationRunRecord, type RunUserRecord } from "../run/run-queries.js";
import {
  buildAreaFailureCsv,
  findAreaRun,
  findRecentAreaRuns,
  getAreaRunReport,
  type MigrationRunReport,
  type RunView,
  toAreaRunView
} from "../run/run-report.js";
import { SKIP_REASON } from "./mapping.js";
import { parseUserMigrationOptions, type UserMigrationOptions } from "./options-validation.js";
import { hasDetailsUpdated, hasListPreferencesChanged, isExistingUserChanged, RUN_USER_OUTCOME } from "./run-user-report.js";
import { buildUserRunWorkbook } from "./run-workbook.js";
import { USER_MIGRATION_AREA } from "./user-migration.js";

// A dry run that stopped part way did not plan every user, so only a finished one can be migrated
const MIGRATABLE_DRY_RUN_STATUSES: ReadonlySet<string> = new Set([RUN_STATUS.COMPLETED, RUN_STATUS.COMPLETED_WITH_ERRORS]);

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
): Promise<UserMigrationRunReport | undefined> {
  const report = await getAreaRunReport(USERS_AREA, runId, requested, pageSize, t);
  if (!report) return undefined;
  const [userCount, existingUsers] = await Promise.all([countRunUsers(runId), findRunUsers(runId, { outcome: RUN_USER_OUTCOME.EXISTING })]);
  return { ...report, userCount, existingUserChanges: summariseExistingUserChanges(existingUsers) };
}

export async function buildUserMigrationFailureCsv(runId: string, t: MigrationLocale, reason?: string): Promise<string | undefined> {
  return buildAreaFailureCsv(USERS_AREA, runId, t, reason);
}

// Runs from before users were recorded have none, so they have no workbook and are treated as not found
export async function buildUserMigrationWorkbook(runId: string, t: MigrationLocale): Promise<Buffer | undefined> {
  const run = await findAreaRun(USERS_AREA, runId);
  if (!run) return undefined;
  const users = await findRunUsers(runId);
  if (users.length === 0) return undefined;
  return buildUserRunWorkbook(users, { isDryRun: run.mode === RUN_MODE.DRY_RUN }, t);
}

// The options of a finished dry run, so its run page can start a migration of the same users
export async function findMigratableDryRunOptions(runId: string): Promise<UserMigrationOptions | undefined> {
  const run = await findAreaRun(USERS_AREA, runId);
  return run && isMigratableDryRun(run) ? parseUserMigrationOptions(run.options) : undefined;
}

export function toUserRunView(run: MigrationRunRecord, t: MigrationLocale): UserRunView {
  return { ...toAreaRunView(USERS_AREA, run, t), canStartMigration: isMigratableDryRun(run) };
}

export function describeUserMigrationOptions(value: unknown, t: MigrationLocale): string {
  const options = parseUserMigrationOptions(value);
  if (!options) return "";
  if (options.scope === "DATE_RANGE")
    return `${t.scopes.DATE_RANGE}: ${t.dateRange(t.formatDate(options.lastSignedInFrom), t.formatDate(options.lastSignedInTo))}`;
  if (options.scope === "INDIVIDUAL") return `${t.scopes.INDIVIDUAL}: ${options.query}`;
  return t.scopes.ALL;
}

// Existing users are counted as skipped in the tallies, so what a run changes for them to match OG CaTH is summed here
function summariseExistingUserChanges(users: RunUserRecord[]): ExistingUserChanges {
  return {
    usersChanged: users.filter(isExistingUserChanged).length,
    detailsUpdated: users.filter(hasDetailsUpdated).length,
    subscriptionsAdded: users.reduce((sum, user) => sum + user.subscriptionsAdded, 0),
    subscriptionsRemoved: users.reduce((sum, user) => sum + user.subscriptionsRemoved, 0),
    listPreferencesChanged: users.filter(hasListPreferencesChanged).length
  };
}

function isMigratableDryRun(run: MigrationRunRecord): boolean {
  return run.mode === RUN_MODE.DRY_RUN && MIGRATABLE_DRY_RUN_STATUSES.has(run.status);
}

export interface UserMigrationRunReport extends MigrationRunReport {
  userCount: number;
  existingUserChanges: ExistingUserChanges;
}

export interface ExistingUserChanges {
  usersChanged: number;
  detailsUpdated: number;
  subscriptionsAdded: number;
  subscriptionsRemoved: number;
  listPreferencesChanged: number;
}

export interface UserRunView extends RunView {
  canStartMigration: boolean;
}
