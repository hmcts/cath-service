import Papa from "papaparse";
import type { en } from "../locales/publications/en.js";
import { type FailureSection, findFailureSections } from "../run/failure-sections.js";
import { RUN_MODE } from "../run/run-lifecycle.js";
import { type FailureRecord, findAllFailures, findRecentRuns, findRunById, type MigrationRunRecord } from "../run/run-queries.js";
import { PUBLICATION_FAILURE_REASON, PUBLICATION_RECORD_TYPE, PUBLICATION_RECORD_TYPES, PUBLICATION_SKIP_REASON } from "./mapping.js";
import { parsePublicationMigrationOptions, UUID_PATTERN } from "./options-validation.js";
import { PUBLICATION_MIGRATION_AREA } from "./publication-migration.js";
import { findRunSourceSummary, type RunSourceSummary } from "./run-summary-queries.js";

const HISTORY_SIZE = 20;
const SKIP_REASON_ORDER: string[] = Object.values(PUBLICATION_SKIP_REASON);
const FAILURE_REASON_ORDER: string[] = Object.values(PUBLICATION_FAILURE_REASON);

const STATUS_TAG_CLASSES: Record<string, string> = {
  COMPLETED: "govuk-tag--green",
  IN_PROGRESS: "govuk-tag--blue",
  FAILED: "govuk-tag--red",
  COMPLETED_WITH_ERRORS: "govuk-tag--orange"
};

export async function findRecentPublicationRuns(): Promise<MigrationRunRecord[]> {
  return findRecentRuns(PUBLICATION_MIGRATION_AREA, { modes: [RUN_MODE.MIGRATE, RUN_MODE.DRY_RUN], take: HISTORY_SIZE });
}

export async function getPublicationMigrationRun(
  runId: string,
  requested: { reason?: string; page: number },
  pageSize: number,
  t: PublicationMigrationLocale
): Promise<PublicationMigrationRunReport | undefined> {
  const run = await findPublicationRun(runId);
  if (!run) return undefined;
  const [sections, sourceSummary] = await Promise.all([
    findFailureSections(runId, { reasonOrder: FAILURE_REASON_ORDER, ...requested, pageSize }),
    findRunSourceSummary(runId)
  ]);

  return {
    run,
    sourceSummary,
    totalFailures: sections.reduce((sum, section) => sum + section.total, 0),
    failureSections: sections.map(({ failures, ...section }) => ({
      ...section,
      label: labelOf(t.failureReasons, section.reason),
      rows: failures.map((failure) => toPublicationFailureRow(failure, t))
    }))
  };
}

// With a reason, only that reason's failures; a reason with none in the run is treated as not found
export async function buildPublicationMigrationFailureCsv(runId: string, t: PublicationMigrationLocale, reason?: string): Promise<string | undefined> {
  if (!(await findPublicationRun(runId))) return undefined;
  const failures = await findAllFailures(runId, reason);
  if (reason && failures.length === 0) return undefined;

  const headings = t.csvHeadings;
  const rows = failures.map((failure) => {
    const row = toPublicationFailureRow(failure, t);
    return [row.artefactId, row.recordType, row.fileName, row.reason, row.detail];
  });
  return Papa.unparse(
    { fields: [headings.artefactId, headings.recordType, headings.fileName, headings.reason, headings.detail], data: rows },
    { escapeFormulae: true }
  );
}

export function toPublicationRunView(run: MigrationRunRecord, t: PublicationMigrationLocale): PublicationRunView {
  return {
    runId: run.runId,
    startedAt: t.formatDateTime(run.startedAt),
    finishedAt: run.finishedAt ? t.formatDateTime(run.finishedAt) : undefined,
    startedByEmail: run.startedByEmail,
    modeText: labelOf(t.modes, run.mode),
    isDryRun: run.mode === RUN_MODE.DRY_RUN,
    isInProgress: run.status === "IN_PROGRESS",
    statusTag: { text: labelOf(t.statuses, run.status), classes: STATUS_TAG_CLASSES[run.status] ?? "govuk-tag--grey" },
    reasonText: run.failureReason ? labelOf(t.stopReasons, run.failureReason) : undefined,
    optionsText: describePublicationMigrationOptions(run.options, t),
    tallies: PUBLICATION_RECORD_TYPES.map((recordType) => {
      const tally = run.tallies.find((entry) => entry.recordType === recordType);
      return {
        recordType: labelOf(t.recordTypes, recordType),
        sourceTotal: tally?.sourceTotal ?? undefined,
        migrated: tally?.migrated ?? 0,
        skipped: tally?.skipped ?? 0,
        failed: tally?.failed ?? 0
      };
    }),
    skipReasons: toSkipReasonRows(run.skips, t)
  };
}

export function describePublicationMigrationOptions(value: unknown, t: PublicationMigrationLocale): string {
  const options = parsePublicationMigrationOptions(value);
  if (!options) return "";
  if (options.scope === "INDIVIDUAL") return `${t.scopes.INDIVIDUAL}: ${options.artefactId}`;

  const scope =
    options.scope === "DATE_RANGE" ? `${t.scopes.DATE_RANGE}: ${t.dateRange(t.formatDate(options.dateFrom), t.formatDate(options.dateTo))}` : t.scopes.ALL;
  const systems = options.sourceSystems.length > 0 ? options.sourceSystems.map((system) => t.sourceSystems[system]).join(", ") : t.allSourceSystems;
  return [scope, t.sourceSystemsText(systems), ...(options.includeExpired ? [t.includingExpired] : [])].join("; ");
}

async function findPublicationRun(runId: string): Promise<MigrationRunRecord | undefined> {
  if (!UUID_PATTERN.test(runId)) return undefined;
  const run = await findRunById(runId);
  return run && run.area === PUBLICATION_MIGRATION_AREA ? run : undefined;
}

// A file failure's source ID is the file name, under its artefact's ID
function toPublicationFailureRow(failure: FailureRecord, t: PublicationMigrationLocale): PublicationFailureRow {
  const isFile = failure.recordType === PUBLICATION_RECORD_TYPE.FILE;
  return {
    artefactId: isFile ? (failure.parentSourceId ?? "") : failure.sourceId,
    recordType: labelOf(t.recordTypes, failure.recordType),
    fileName: isFile ? failure.sourceId : "",
    reason: labelOf(t.failureReasons, failure.reason),
    detail: failure.detail ?? ""
  };
}

// One row per reason with a skipped artefact or file, in a fixed order; a code with no label sorts last
function toSkipReasonRows(skips: MigrationRunRecord["skips"], t: PublicationMigrationLocale): PublicationSkipReasonRow[] {
  const countOf = (reason: string, recordType: string) => skips.find((skip) => skip.reason === reason && skip.recordType === recordType)?.count ?? 0;
  const unknownReasons = [...new Set(skips.map((skip) => skip.reason))].filter((reason) => !SKIP_REASON_ORDER.includes(reason));

  return [...SKIP_REASON_ORDER, ...unknownReasons]
    .map((reason) => ({
      reason: labelOf(t.skipReasons, reason),
      artefacts: countOf(reason, PUBLICATION_RECORD_TYPE.ARTEFACT),
      files: countOf(reason, PUBLICATION_RECORD_TYPE.FILE)
    }))
    .filter((row) => row.artefacts > 0 || row.files > 0);
}

function labelOf(labels: Record<string, string>, code: string): string {
  return labels[code] ?? code;
}

export type PublicationMigrationLocale = typeof en;

export interface PublicationMigrationRunReport {
  run: MigrationRunRecord;
  sourceSummary?: RunSourceSummary;
  totalFailures: number;
  failureSections: PublicationFailureSectionReport[];
}

export interface PublicationFailureSectionReport extends Omit<FailureSection, "failures"> {
  label: string;
  rows: PublicationFailureRow[];
}

export interface PublicationFailureRow {
  artefactId: string;
  recordType: string;
  fileName: string;
  reason: string;
  detail: string;
}

export interface PublicationRunView {
  runId: string;
  startedAt: string;
  finishedAt?: string;
  startedByEmail: string;
  modeText: string;
  isDryRun: boolean;
  isInProgress: boolean;
  statusTag: { text: string; classes: string };
  reasonText?: string;
  optionsText: string;
  tallies: { recordType: string; sourceTotal?: number; migrated: number; skipped: number; failed: number }[];
  skipReasons: PublicationSkipReasonRow[];
}

export interface PublicationSkipReasonRow {
  reason: string;
  artefacts: number;
  files: number;
}
