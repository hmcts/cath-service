import Papa from "papaparse";
import type { en } from "../locales/publications/en.js";
import { type FailureSection, findFailureSections } from "../run/failure-sections.js";
import { findNoteSections, type NoteSection } from "../run/note-sections.js";
import { RUN_MODE } from "../run/run-lifecycle.js";
import {
  type FailureRecord,
  findAllFailures,
  findAllNotes,
  findRecentRuns,
  findRunById,
  type MigrationRunRecord,
  type NoteRecord
} from "../run/run-queries.js";
import {
  PUBLICATION_EXCLUSION_REASON,
  PUBLICATION_FAILURE_REASON,
  PUBLICATION_NOTE_KIND,
  PUBLICATION_RECORD_TYPE,
  PUBLICATION_RECORD_TYPES,
  PUBLICATION_SKIP_REASON
} from "./mapping.js";
import { type PublicationMigrationOptions, parsePublicationMigrationOptions, UUID_PATTERN } from "./options-validation.js";
import { PUBLICATION_MIGRATION_AREA } from "./publication-migration.js";
import { countRunPublications } from "./run-publication-queries.js";
import { findRunSourceSummary, type RunSourceSummary } from "./run-summary-queries.js";

const HISTORY_SIZE = 20;
const SKIP_REASON_ORDER: string[] = Object.values(PUBLICATION_SKIP_REASON);
const FAILURE_REASON_ORDER: string[] = Object.values(PUBLICATION_FAILURE_REASON);
const NOTE_REASON_ORDER: Record<PublicationNoteKind, string[]> = {
  NOT_MIGRATED: Object.values(PUBLICATION_EXCLUSION_REASON)
};

const STATUS_TAG_CLASSES: Record<string, string> = {
  COMPLETED: "govuk-tag--green",
  IN_PROGRESS: "govuk-tag--blue",
  FAILED: "govuk-tag--red",
  COMPLETED_WITH_ERRORS: "govuk-tag--orange"
};

export async function findRecentPublicationRuns(): Promise<MigrationRunRecord[]> {
  return findRecentRuns(PUBLICATION_MIGRATION_AREA, { modes: [RUN_MODE.MIGRATE, RUN_MODE.DRY_RUN], take: HISTORY_SIZE });
}

// A requested note reason only expands a section of the requested kind, so the failure and note accordions page apart
export async function getPublicationMigrationRun(
  runId: string,
  requested: PublicationRunRequest,
  pageSize: number,
  t: PublicationMigrationLocale
): Promise<PublicationMigrationRunReport | undefined> {
  const run = await findPublicationRun(runId);
  if (!run) return undefined;
  const noteSectionsOf = (kind: PublicationNoteKind) =>
    findNoteSections(runId, {
      kind,
      reasonOrder: NOTE_REASON_ORDER[kind],
      ...(requested.note?.kind === kind ? { reason: requested.note.reason, page: requested.note.page } : { page: 1 }),
      pageSize
    });
  const [sections, notMigrated, sourceSummary, totalPublications] = await Promise.all([
    findFailureSections(runId, { reasonOrder: FAILURE_REASON_ORDER, reason: requested.reason, page: requested.page, pageSize }),
    noteSectionsOf(PUBLICATION_NOTE_KIND.NOT_MIGRATED),
    findRunSourceSummary(runId),
    countRunPublications(runId)
  ]);

  return {
    run,
    sourceSummary,
    totalPublications,
    totalFailures: totalOf(sections),
    failureSections: sections.map(({ failures, ...section }) => ({
      ...section,
      label: labelOf(t.failureReasons, section.reason),
      rows: failures.map((failure) => toPublicationFailureRow(failure, t))
    })),
    totalNotMigrated: totalOf(notMigrated),
    notMigratedSections: toNoteSectionReports(notMigrated, t.skipReasons)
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

// As the failure CSV, for one kind of note; an unknown kind, or a reason with no notes of that kind, is not found
export async function buildPublicationMigrationNoteCsv(
  runId: string,
  kind: string,
  t: PublicationMigrationLocale,
  reason?: string
): Promise<string | undefined> {
  if (!isNoteKind(kind) || !(await findPublicationRun(runId))) return undefined;
  const notes = await findAllNotes(runId, kind, reason);
  if (reason && notes.length === 0) return undefined;

  const headings = t.csvHeadings;
  const labels = t.skipReasons;
  const rows = notes.map((note) => {
    const row = toPublicationNoteRow(note, labels);
    return [row.artefactId, row.reason, row.detail];
  });
  return Papa.unparse({ fields: [headings.artefactId, headings.reason, headings.detail], data: rows }, { escapeFormulae: true });
}

// A dry run that finished without a failure can be followed by a migration with the same options
export async function findMigratablePublicationDryRunOptions(runId: string): Promise<PublicationMigrationOptions | undefined> {
  const run = await findPublicationRun(runId);
  return run && isMigratable(run) ? parsePublicationMigrationOptions(run.options) : undefined;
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
    isMigratable: isMigratable(run),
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
  const { locationName, locationWelshName } = options;
  const court = locationName !== undefined && locationWelshName !== undefined ? [t.courtText({ locationName, locationWelshName })] : [];
  return [scope, ...court, t.sourceSystemsText(systems), ...(options.includeExpired ? [t.includingExpired] : [])].join("; ");
}

export async function findPublicationRun(runId: string): Promise<MigrationRunRecord | undefined> {
  if (!UUID_PATTERN.test(runId)) return undefined;
  const run = await findRunById(runId);
  return run && run.area === PUBLICATION_MIGRATION_AREA ? run : undefined;
}

function isMigratable(run: MigrationRunRecord): boolean {
  return run.mode === RUN_MODE.DRY_RUN && run.status === "COMPLETED";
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

function totalOf(sections: { total: number }[]): number {
  return sections.reduce((sum, section) => sum + section.total, 0);
}

function toNoteSectionReports(sections: NoteSection[], labels: Record<string, string>): PublicationNoteSectionReport[] {
  return sections.map(({ notes, ...section }) => ({
    ...section,
    label: labelOf(labels, section.reason),
    rows: notes.map((note) => toPublicationNoteRow(note, labels))
  }));
}

// Notes are about artefacts, so the source ID is the artefact's ID
function toPublicationNoteRow(note: NoteRecord, labels: Record<string, string>): PublicationNoteRow {
  return { artefactId: note.sourceId, reason: labelOf(labels, note.reason), detail: note.detail ?? "" };
}

function isNoteKind(kind: string): kind is PublicationNoteKind {
  return Object.values<string>(PUBLICATION_NOTE_KIND).includes(kind);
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
export type PublicationNoteKind = (typeof PUBLICATION_NOTE_KIND)[keyof typeof PUBLICATION_NOTE_KIND];

export interface PublicationRunRequest {
  reason?: string;
  page: number;
  note?: { kind: string; reason: string; page: number };
}

export interface PublicationMigrationRunReport {
  run: MigrationRunRecord;
  sourceSummary?: RunSourceSummary;
  // Publications the run migrated, or would migrate, in its Excel report
  totalPublications: number;
  totalFailures: number;
  failureSections: PublicationFailureSectionReport[];
  totalNotMigrated: number;
  notMigratedSections: PublicationNoteSectionReport[];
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

export interface PublicationNoteSectionReport extends Omit<NoteSection, "notes"> {
  label: string;
  rows: PublicationNoteRow[];
}

export interface PublicationNoteRow {
  artefactId: string;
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
  isMigratable: boolean;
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
