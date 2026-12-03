import type { NewFailure, NewNote, SkipCounts, TallyCounts } from "../run/run-queries.js";
import { DATA_FAILURE_REASONS, PUBLICATION_NOTE_KIND, PUBLICATION_RECORD_TYPE, PUBLICATION_SKIP_REASON } from "./mapping.js";
import type { NewRunPublication } from "./run-publication-queries.js";

export function emptyPublicationResult(): PublicationResult {
  return {
    tallies: { ARTEFACT: emptyTally(), FILE: emptyTally() },
    skips: { ARTEFACT: {}, FILE: {} },
    failures: [],
    notes: [],
    publications: [],
    failureCount: 0,
    thresholdFailures: 0,
    processed: 0,
    files: 0,
    bytes: 0,
    bytesCopied: 0,
    checksumOnlyFiles: 0
  };
}

export function addOutcome(result: PublicationResult, outcome: ArtefactOutcome): PublicationResult {
  const fileOutcomes = outcome.files.reduce(
    (counts, file) => ({
      tally: increment(counts.tally, file.kind),
      skips: file.kind === "skipped" ? addSkip(counts.skips, file.reason) : counts.skips
    }),
    { tally: result.tallies.FILE, skips: result.skips.FILE }
  );

  return {
    tallies: { ARTEFACT: increment(result.tallies.ARTEFACT, outcome.artefact.kind), FILE: fileOutcomes.tally },
    skips: {
      ARTEFACT: outcome.artefact.kind === "skipped" ? addSkip(result.skips.ARTEFACT, outcome.artefact.reason) : result.skips.ARTEFACT,
      FILE: fileOutcomes.skips
    },
    failures: [...result.failures, ...outcome.failures],
    notes: [...result.notes, ...outcome.notes],
    publications: result.publications,
    failureCount: result.failureCount + outcome.failures.length,
    thresholdFailures: result.thresholdFailures + (countsTowardsThreshold(outcome) ? 1 : 0),
    processed: result.processed + 1,
    files: result.files + outcome.files.length,
    bytes: result.bytes + outcome.bytes,
    bytesCopied: result.bytesCopied + outcome.bytesCopied,
    checksumOnlyFiles: result.checksumOnlyFiles + outcome.checksumOnlyFiles
  };
}

export function addResults(total: PublicationResult, added: PublicationResult): PublicationResult {
  const sumTally = (a: TallyCounts, b: TallyCounts) => ({ migrated: a.migrated + b.migrated, skipped: a.skipped + b.skipped, failed: a.failed + b.failed });
  const sumSkips = (a: SkipCounts, b: SkipCounts) => {
    const skips = { ...a };
    for (const [reason, count] of Object.entries(b)) skips[reason] = (skips[reason] ?? 0) + count;
    return skips;
  };

  return {
    tallies: { ARTEFACT: sumTally(total.tallies.ARTEFACT, added.tallies.ARTEFACT), FILE: sumTally(total.tallies.FILE, added.tallies.FILE) },
    skips: { ARTEFACT: sumSkips(total.skips.ARTEFACT, added.skips.ARTEFACT), FILE: sumSkips(total.skips.FILE, added.skips.FILE) },
    failures: [...total.failures, ...added.failures],
    notes: [...total.notes, ...added.notes],
    publications: [...total.publications, ...added.publications],
    failureCount: total.failureCount + added.failureCount,
    thresholdFailures: total.thresholdFailures + added.thresholdFailures,
    processed: total.processed + added.processed,
    files: total.files + added.files,
    bytes: total.bytes + added.bytes,
    bytesCopied: total.bytesCopied + added.bytesCopied,
    checksumOnlyFiles: total.checksumOnlyFiles + added.checksumOnlyFiles
  };
}

// An artefact that is not migrated takes its files with it, each skipped for the given reason
export function artefactNotMigrated(
  artefactId: string,
  fileCount: number,
  failure: { reason: string; detail?: string } | { skipReason: string },
  fileSkipReason: string
): ArtefactOutcome {
  const files = Array.from({ length: fileCount }, () => ({ kind: "skipped" as const, reason: fileSkipReason }));
  if ("skipReason" in failure) {
    return { artefact: { kind: "skipped", reason: failure.skipReason }, files, failures: [], notes: [], bytes: 0, bytesCopied: 0, checksumOnlyFiles: 0 };
  }
  return {
    artefact: { kind: "failed" },
    files,
    failures: [{ recordType: PUBLICATION_RECORD_TYPE.ARTEFACT, sourceId: artefactId, reason: failure.reason, detail: failure.detail }],
    notes: [],
    bytes: 0,
    bytesCopied: 0,
    checksumOnlyFiles: 0
  };
}

// OG CaTH data left out on purpose: a skip, with a note saying why, whatever happened to the day's files
export function artefactExcluded(artefactId: string, fileCount: number, exclusion: { reason: string; detail: string }): ArtefactOutcome {
  const note: NewNote = {
    recordType: PUBLICATION_RECORD_TYPE.ARTEFACT,
    sourceId: artefactId,
    kind: PUBLICATION_NOTE_KIND.NOT_MIGRATED,
    reason: exclusion.reason,
    detail: exclusion.detail
  };
  return { ...artefactNotMigrated(artefactId, fileCount, { skipReason: exclusion.reason }, PUBLICATION_SKIP_REASON.ARTEFACT_NOT_MIGRATED), notes: [note] };
}

// A failed artefact counts unless OG CaTH's data is the reason (see DATA_FAILURE_REASONS)
function countsTowardsThreshold(outcome: ArtefactOutcome): boolean {
  if (outcome.artefact.kind !== "failed") return false;
  const failure = outcome.failures.find(({ recordType }) => recordType === PUBLICATION_RECORD_TYPE.ARTEFACT);
  return !failure || !DATA_FAILURE_REASONS.includes(failure.reason);
}

function emptyTally(): TallyCounts {
  return { migrated: 0, skipped: 0, failed: 0 };
}

function increment(tally: TallyCounts, kind: OutcomeKind): TallyCounts {
  return { ...tally, [kind]: tally[kind] + 1 };
}

function addSkip(skips: SkipCounts, reason: string): SkipCounts {
  return { ...skips, [reason]: (skips[reason] ?? 0) + 1 };
}

type OutcomeKind = "migrated" | "skipped" | "failed";

export type RecordOutcome = { kind: "migrated" } | { kind: "skipped"; reason: string } | { kind: "failed" };

export interface ArtefactOutcome {
  artefact: RecordOutcome;
  files: RecordOutcome[];
  failures: NewFailure[];
  // Exclusions, noted against the artefact for the run page
  notes: NewNote[];
  // Bytes of the artefact's files found in OG CaTH, and of those copied (would be copied, in a dry run)
  bytes: number;
  bytesCopied: number;
  // Copied files OG CaTH gave no size for, so checked by the zip's CRC-32 only
  checksumOnlyFiles: number;
}

export interface PublicationResult {
  tallies: { ARTEFACT: TallyCounts; FILE: TallyCounts };
  skips: { ARTEFACT: SkipCounts; FILE: SkipCounts };
  failures: NewFailure[];
  notes: NewNote[];
  // Artefacts migrated (would be migrated, in a dry run), for the run's Excel report
  publications: NewRunPublication[];
  failureCount: number;
  // Failed artefacts the failure threshold counts
  thresholdFailures: number;
  processed: number;
  files: number;
  bytes: number;
  bytesCopied: number;
  checksumOnlyFiles: number;
}
