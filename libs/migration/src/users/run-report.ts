import { en } from "../locales/en.js";
import { buildFailureCsv, type FailureRow, type MigrationLocale, toFailureRow } from "../run/failure-csv.js";
import { type FailureSection, findFailureSections } from "../run/failure-sections.js";
import { RUN_MODE, RUN_TRIGGER } from "../run/run-lifecycle.js";
import { findAllFailures, findRecentRuns, findRunById, type MigrationRunRecord } from "../run/run-queries.js";
import { USER_RECORD_TYPES } from "./batch-tally.js";
import { RECORD_TYPE, SKIP_REASON } from "./mapping.js";
import { parseUserMigrationOptions } from "./options-validation.js";
import { USER_MIGRATION_AREA } from "./user-migration.js";

const HISTORY_SIZE = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SKIP_REASON_ORDER: string[] = Object.values(SKIP_REASON);
const FAILURE_REASON_ORDER: string[] = Object.keys(en.failureReasons);

const STATUS_TAG_CLASSES: Record<string, string> = {
  COMPLETED: "govuk-tag--green",
  IN_PROGRESS: "govuk-tag--blue",
  FAILED: "govuk-tag--red",
  COMPLETED_WITH_ERRORS: "govuk-tag--orange"
};

// Migrations and dry runs only, so a run of a retired mode still in an environment's database is not listed
export async function findRecentUserRuns(): Promise<MigrationRunRecord[]> {
  return findRecentRuns(USER_MIGRATION_AREA, { modes: [RUN_MODE.MIGRATE, RUN_MODE.DRY_RUN], take: HISTORY_SIZE });
}

export async function getUserMigrationRun(
  runId: string,
  requested: { reason?: string; page: number },
  pageSize: number,
  t: MigrationLocale
): Promise<UserMigrationRunReport | undefined> {
  const run = await findUserRun(runId);
  if (!run) return undefined;
  const sections = await findFailureSections(runId, { reasonOrder: FAILURE_REASON_ORDER, ...requested, pageSize });

  return {
    run,
    totalFailures: sections.reduce((sum, section) => sum + section.total, 0),
    failureSections: sections.map(({ failures, ...section }) => ({
      ...section,
      label: t.failureReasons[section.reason as keyof MigrationLocale["failureReasons"]] ?? section.reason,
      rows: failures.map((failure) => toFailureRow(failure, t))
    }))
  };
}

// With a reason, only that reason's failures; a reason with none in the run is treated as not found
export async function buildUserMigrationFailureCsv(runId: string, t: MigrationLocale, reason?: string): Promise<string | undefined> {
  if (!(await findUserRun(runId))) return undefined;
  const failures = await findAllFailures(runId, reason);
  if (reason && failures.length === 0) return undefined;
  return buildFailureCsv(failures, t);
}

export function toUserRunView(run: MigrationRunRecord, t: MigrationLocale): UserRunView {
  // A scheduled run has no person behind it, so who started it comes from its trigger, not its (null) email
  const isScheduled = run.triggerType === RUN_TRIGGER.SCHEDULED;
  return {
    runId: run.runId,
    startedAt: t.formatDateTime(run.startedAt),
    finishedAt: run.finishedAt ? t.formatDateTime(run.finishedAt) : undefined,
    startedByEmail: run.startedByEmail,
    isScheduled,
    startedByText: isScheduled ? t.triggers.SCHEDULED : (run.startedByEmail ?? ""),
    modeText: t.modes[run.mode as keyof MigrationLocale["modes"]] ?? run.mode,
    isDryRun: run.mode === RUN_MODE.DRY_RUN,
    isInProgress: run.status === "IN_PROGRESS",
    statusTag: {
      text: t.statuses[run.status as keyof MigrationLocale["statuses"]] ?? run.status,
      classes: STATUS_TAG_CLASSES[run.status] ?? "govuk-tag--grey"
    },
    reasonText: run.failureReason ? (t.stopReasons[run.failureReason as keyof MigrationLocale["stopReasons"]] ?? run.failureReason) : undefined,
    optionsText: describeUserMigrationOptions(run.options, t),
    tallies: USER_RECORD_TYPES.map((recordType) => {
      const tally = run.tallies.find((entry) => entry.recordType === recordType);
      return {
        recordType: t.recordTypes[recordType],
        sourceTotal: tally?.sourceTotal ?? undefined,
        migrated: tally?.migrated ?? 0,
        skipped: tally?.skipped ?? 0,
        failed: tally?.failed ?? 0
      };
    }),
    skipReasons: toSkipReasonRows(run.skips, t)
  };
}

export function describeUserMigrationOptions(value: unknown, t: MigrationLocale): string {
  const options = parseUserMigrationOptions(value);
  if (!options) return "";
  if (options.scope === "DATE_RANGE")
    return `${t.scopes.DATE_RANGE}: ${t.dateRange(t.formatDate(options.lastSignedInFrom), t.formatDate(options.lastSignedInTo))}`;
  if (options.scope === "INDIVIDUAL") return `${t.scopes.INDIVIDUAL}: ${options.query}`;
  return t.scopes.ALL;
}

async function findUserRun(runId: string): Promise<MigrationRunRecord | undefined> {
  if (!UUID.test(runId)) return undefined;
  const run = await findRunById(runId);
  return run && run.area === USER_MIGRATION_AREA ? run : undefined;
}

// One row per reason with a skipped user or subscription, in a fixed order; a code with no label sorts last
function toSkipReasonRows(skips: MigrationRunRecord["skips"], t: MigrationLocale): SkipReasonRow[] {
  const countOf = (reason: string, recordType: string) => skips.find((skip) => skip.reason === reason && skip.recordType === recordType)?.count ?? 0;
  const unknownReasons = [...new Set(skips.map((skip) => skip.reason))].filter((reason) => !SKIP_REASON_ORDER.includes(reason));

  return [...SKIP_REASON_ORDER, ...unknownReasons]
    .map((reason) => ({
      reason: t.skipReasons[reason as keyof MigrationLocale["skipReasons"]] ?? reason,
      users: countOf(reason, RECORD_TYPE.USER),
      subscriptions: countOf(reason, RECORD_TYPE.SUBSCRIPTION)
    }))
    .filter((row) => row.users > 0 || row.subscriptions > 0);
}

export interface UserMigrationRunReport {
  run: MigrationRunRecord;
  totalFailures: number;
  failureSections: FailureSectionReport[];
}

export interface FailureSectionReport extends Omit<FailureSection, "failures"> {
  label: string;
  rows: FailureRow[];
}

export interface UserRunView {
  runId: string;
  startedAt: string;
  finishedAt?: string;
  startedByEmail: string | null;
  isScheduled: boolean;
  startedByText: string;
  modeText: string;
  isDryRun: boolean;
  isInProgress: boolean;
  statusTag: { text: string; classes: string };
  reasonText?: string;
  optionsText: string;
  tallies: { recordType: string; sourceTotal?: number; migrated: number; skipped: number; failed: number }[];
  skipReasons: SkipReasonRow[];
}

export interface SkipReasonRow {
  reason: string;
  users: number;
  subscriptions: number;
}
