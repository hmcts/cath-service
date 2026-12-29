import { RECORD_TYPE } from "./batch-tally.js";
import { buildFailureCsv, type FailureRow, type MigrationLocale, toFailureRow } from "./failure-csv.js";
import { type FailureSection, findFailureSections } from "./failure-sections.js";
import type { MigrationArea } from "./migration-area.js";
import { RUN_MODE, RUN_TRIGGER } from "./run-lifecycle.js";
import { findAllFailures, findRecentRuns, findRunById, type MigrationRunRecord } from "./run-queries.js";

const HISTORY_SIZE = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS_TAG_CLASSES: Record<string, string> = {
  COMPLETED: "govuk-tag--green",
  IN_PROGRESS: "govuk-tag--blue",
  FAILED: "govuk-tag--red",
  COMPLETED_WITH_ERRORS: "govuk-tag--orange"
};

// Migrations and dry runs only, so a run of a retired mode still in an environment's database is not listed
export async function findRecentAreaRuns(area: MigrationArea): Promise<MigrationRunRecord[]> {
  return findRecentRuns(area.code, { modes: [RUN_MODE.MIGRATE, RUN_MODE.DRY_RUN], take: HISTORY_SIZE });
}

export async function getAreaRunReport(
  area: MigrationArea,
  runId: string,
  requested: { reason?: string; page: number },
  pageSize: number,
  t: MigrationLocale
): Promise<MigrationRunReport | undefined> {
  const run = await findAreaRun(area, runId);
  if (!run) return undefined;
  const sections = await findFailureSections(runId, { reasonOrder: area.failureReasonOrder, ...requested, pageSize });
  const { failureReasons } = area.labels(t);

  return {
    run,
    totalFailures: sections.reduce((sum, section) => sum + section.total, 0),
    failureSections: sections.map(({ failures, ...section }) => ({
      ...section,
      label: failureReasons[section.reason] ?? section.reason,
      rows: failures.map((failure) => toFailureRow(failure, t, failureReasons))
    }))
  };
}

// With a reason, only that reason's failures; a reason with none in the run is treated as not found
export async function buildAreaFailureCsv(area: MigrationArea, runId: string, t: MigrationLocale, reason?: string): Promise<string | undefined> {
  if (!(await findAreaRun(area, runId))) return undefined;
  const failures = await findAllFailures(runId, reason);
  if (reason && failures.length === 0) return undefined;
  const { failureReasons, userIdHeading } = area.labels(t);
  return buildFailureCsv(failures, t, { failureReasons, userIdHeading });
}

export function toAreaRunView(area: MigrationArea, run: MigrationRunRecord, t: MigrationLocale): RunView {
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
    optionsText: area.describeOptions(run.options, t),
    tallies: area.recordTypes.map((recordType) => {
      const tally = run.tallies.find((entry) => entry.recordType === recordType);
      return {
        recordType: t.recordTypes[recordType as keyof MigrationLocale["recordTypes"]] ?? recordType,
        sourceTotal: tally?.sourceTotal ?? undefined,
        migrated: tally?.migrated ?? 0,
        skipped: tally?.skipped ?? 0,
        failed: tally?.failed ?? 0
      };
    }),
    skipReasons: toSkipReasonRows(run.skips, area, area.labels(t).skipReasons)
  };
}

export async function findAreaRun(area: MigrationArea, runId: string): Promise<MigrationRunRecord | undefined> {
  if (!UUID.test(runId)) return undefined;
  const run = await findRunById(runId);
  return run && run.area === area.code ? run : undefined;
}

// One row per reason with a skipped user or subscription, in the area's order; a code with no label sorts last
function toSkipReasonRows(skips: MigrationRunRecord["skips"], area: MigrationArea, labels: Record<string, string>): SkipReasonRow[] {
  const countOf = (reason: string, recordType: string) => skips.find((skip) => skip.reason === reason && skip.recordType === recordType)?.count ?? 0;
  const unknownReasons = [...new Set(skips.map((skip) => skip.reason))].filter((reason) => !area.skipReasonOrder.includes(reason));

  return [...area.skipReasonOrder, ...unknownReasons]
    .map((reason) => ({
      reason: labels[reason] ?? reason,
      users: countOf(reason, RECORD_TYPE.USER),
      subscriptions: countOf(reason, RECORD_TYPE.SUBSCRIPTION)
    }))
    .filter((row) => row.users > 0 || row.subscriptions > 0);
}

export interface MigrationRunReport {
  run: MigrationRunRecord;
  totalFailures: number;
  failureSections: FailureSectionReport[];
}

export interface FailureSectionReport extends Omit<FailureSection, "failures"> {
  label: string;
  rows: FailureRow[];
}

export interface RunView {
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
