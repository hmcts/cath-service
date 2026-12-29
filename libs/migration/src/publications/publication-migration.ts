import { isThresholdExceeded } from "../run/failure-threshold.js";
import { logRunFinished } from "../run/run-audit.js";
import {
  type AcquireResult,
  acquireRun,
  deriveFinalStatus,
  HEARTBEAT_INTERVAL_MS,
  RUN_MODE,
  type RunMode,
  STOP_REASON,
  type StopReason,
  trackRun
} from "../run/run-lifecycle.js";
import {
  findRunById,
  finishRun,
  incrementTallies,
  type MigrationRunRecord,
  type RunActor,
  recordFailures,
  recordHeartbeat,
  recordNotes,
  setSourceTotals
} from "../run/run-queries.js";
import { type ArtefactContext, processArtefact } from "./artefact-processing.js";
import { errorName } from "./error-name.js";
import { type MappingResult, mapPublication, PUBLICATION_FAILURE_REASON, PUBLICATION_RECORD_TYPE, PUBLICATION_RECORD_TYPES, supersedeKey } from "./mapping.js";
import { type PublicationMigrationOptions, parsePublicationMigrationOptions } from "./options-validation.js";
import { addOutcome, addResults, artefactExcluded, artefactNotMigrated, emptyPublicationResult, type PublicationResult } from "./publication-tally.js";
import { loadPublicationReferenceData, type PublicationReferenceData } from "./reference-data.js";
import { recordRunPublications, toRunPublication } from "./run-publication-queries.js";
import { type RunSourceSummary, saveRunSourceSummary } from "./run-summary-queries.js";
import { filterPublications, groupByLastReceivedDay, neighbouringDays, summariseSource } from "./selection.js";
import {
  type DayRange,
  type FileBundle,
  FileBundleError,
  type ManifestEntry,
  type PublicationSource,
  PublicationSourceUnavailableError,
  RunStoppedError,
  type SourcePublication
} from "./source.js";
import { createPublicationSource } from "./source-factory.js";
import { findExistingArtefacts, findSupersedeKeyHolders } from "./target-queries.js";

export const PUBLICATION_MIGRATION_AREA = "PUBLICATIONS";

const CHUNK_SIZE = 100;
// How often a run checks for a stop request while a download is in progress; SIGTERM allows about 25 seconds
const STOP_POLL_MS = 1_000;

// Starts the run in this pod without awaiting it, so the request redirects straight away (PRG)
export async function startPublicationMigration(request: { mode: RunMode; options: PublicationMigrationOptions; actor: RunActor }): Promise<AcquireResult> {
  const result = await acquireRun({
    area: PUBLICATION_MIGRATION_AREA,
    mode: request.mode,
    options: request.options,
    recordTypes: PUBLICATION_RECORD_TYPES,
    actor: request.actor
  });
  if (result.kind === "acquired") {
    runPublicationMigration(result.runId).catch((error) => console.error(`Migrate publications run crashed: runId=${result.runId} error=${errorName(error)}`));
  }
  return result;
}

// Independent of Express, so a cron job could run QUEUED runs through the same function if web pods prove too short-lived
export async function runPublicationMigration(runId: string): Promise<void> {
  const handle = trackRun(runId);
  // Once another pod has recovered this run as stale, its lock is gone and a second run may start, so stop writing
  let hasLostLock = false;
  const beat = async () => {
    if (!(await recordHeartbeat(runId))) hasLostLock = true;
  };
  const shouldStop = () => hasLostLock || handle.isStopRequested();
  const heartbeat = setInterval(() => beat().catch(() => undefined), HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();
  // A day's download can take many minutes, so a stop request aborts it rather than waiting for it to finish
  const abort = new AbortController();
  const stopWatch = setInterval(() => {
    if (shouldStop()) abort.abort();
  }, STOP_POLL_MS);
  stopWatch.unref();

  let run: MigrationRunRecord | null = null;
  let totals = emptyPublicationResult();
  let stopReason: StopReason | undefined;

  try {
    run = await findRunById(runId);
    const options = run ? parsePublicationMigrationOptions(run.options) : undefined;
    if (!run || !options) throw new Error("Run or its options could not be read");

    const source = createPublicationSource();
    if (!source) throw new PublicationSourceUnavailableError("not-configured");

    const publications = await source.fetchPublications("background", abort.signal);
    // The fetch can outlast the stale-run window, so check the lock before writing anything
    await beat();
    if (shouldStop()) {
      stopReason = STOP_REASON.INTERRUPTED;
      return;
    }

    const selected = filterPublications(publications, options);
    const summary: RunSourceSummary = { ...summariseSource(publications), files: 0, bytes: 0, bytesCopied: 0, checksumOnlyFiles: 0 };
    await setSourceTotals(runId, { [PUBLICATION_RECORD_TYPE.ARTEFACT]: selected.length, [PUBLICATION_RECORD_TYPE.FILE]: 0 });
    await saveRunSourceSummary(runId, summary);

    const runContext = {
      runId,
      isDryRun: run.mode !== RUN_MODE.MIGRATE,
      reference: await loadPublicationReferenceData(),
      shouldStop,
      beat,
      signal: abort.signal
    };
    const days = groupByLastReceivedDay(selected);
    let failedDays = 0;

    for (const [index, [day, dayPublications]] of days.entries()) {
      const outcome = await migrateDay(source, day, dayPublications, runContext, totals);
      totals = outcome.totals;
      if (outcome.isDayFailed) failedDays++;
      await setSourceTotals(runId, { [PUBLICATION_RECORD_TYPE.ARTEFACT]: selected.length, [PUBLICATION_RECORD_TYPE.FILE]: totals.files });
      await saveRunSourceSummary(runId, {
        ...summary,
        files: totals.files,
        bytes: totals.bytes,
        bytesCopied: totals.bytesCopied,
        checksumOnlyFiles: totals.checksumOnlyFiles
      });

      if (outcome.stopReason) {
        stopReason = outcome.stopReason;
        break;
      }
      if (index < days.length - 1 && shouldStop()) {
        stopReason = STOP_REASON.INTERRUPTED;
        break;
      }
    }

    if (!stopReason && days.length > 0 && failedDays === days.length) {
      stopReason = STOP_REASON.SOURCE_UNAVAILABLE;
    }
  } catch (error) {
    stopReason = toStopReason(error);
    console.error(`Migrate publications run stopped: runId=${runId} reason=${stopReason} error=${errorName(error)}`);
  } finally {
    clearInterval(heartbeat);
    clearInterval(stopWatch);
    if (hasLostLock) console.error(`Migrate publications run lost its lock and stopped: runId=${runId}`);
    await finish(runId, run, totals, deriveFinalStatus({ hasFailures: totals.failureCount > 0, stopReason }));
    handle.release();
  }
}

// One day's zip at a time, so temporary disk and memory are bounded by the largest day. Tallies, failures and the
// heartbeat are written every chunk, and the stop signal and failure threshold are checked between chunks.
//
// Artefacts are grouped by their UTC last received day, and PIP's date filter is assumed to read the same days. If
// it reads them in London time, or treats the "to" date as exclusive, an artefact can be missing from its day's
// manifest; those are tried again with one download of the day either side before they fail as missing.
async function migrateDay(
  source: PublicationSource,
  day: string,
  publications: SourcePublication[],
  run: RunContext,
  totals: PublicationResult
): Promise<DayOutcome> {
  if (!day) {
    return { totals: await failAll(run, publications, totals, PUBLICATION_FAILURE_REASON.FILE_MISSING, "no last received date"), isDayFailed: false };
  }

  const first = await migrateRange(source, { from: day, to: day }, publications, run, totals, { isLastTry: false });
  if (first.kind === "bundle-failed") {
    const failed = await failAll(run, publications, totals, first.error.reason, first.error.detail);
    // A day over a size limit says nothing about whether OG CaTH can be reached, so only unreadable days count
    const isDayFailed = first.error.reason === PUBLICATION_FAILURE_REASON.FILE_ERROR;
    return { totals: failed, isDayFailed, stopReason: first.error.isFatal ? STOP_REASON.UNEXPECTED_ERROR : undefined };
  }
  if (first.stopReason || first.notInManifest.length === 0) return { totals: first.totals, isDayFailed: false, stopReason: first.stopReason };

  const range = neighbouringDays(day);
  console.warn(
    `Migrate publications found artefacts missing from their day's manifest, so tries the days either side: runId=${run.runId} day=${day} count=${first.notInManifest.length}`
  );
  const retry = await migrateRange(source, range, first.notInManifest, run, first.totals, { isLastTry: true });
  if (retry.kind === "bundle-failed") {
    const detail = `not in the manifest for ${day}, and the files for ${range.from} to ${range.to} could not be used: ${retry.error.detail}`;
    const failed = await failAll(run, first.notInManifest, first.totals, PUBLICATION_FAILURE_REASON.FILE_MISSING, detail);
    return { totals: failed, isDayFailed: false, stopReason: retry.error.isFatal ? STOP_REASON.UNEXPECTED_ERROR : undefined };
  }
  return { totals: retry.totals, isDayFailed: false, stopReason: retry.stopReason };
}

// Migrates the artefacts found in the range's manifest. On the first try, an artefact that maps but is not in the
// manifest is handed back to be tried in a wider range; on the last try it fails as missing.
async function migrateRange(
  source: PublicationSource,
  range: DayRange,
  publications: SourcePublication[],
  run: RunContext,
  totals: PublicationResult,
  { isLastTry }: { isLastTry: boolean }
): Promise<RangeOutcome> {
  let bundle: FileBundle;
  try {
    bundle = await source.fetchPublicationFiles(range, run.runId, run.signal);
  } catch (error) {
    if (error instanceof RunStoppedError) return { kind: "migrated", totals, notInManifest: [], stopReason: STOP_REASON.INTERRUPTED };
    if (!(error instanceof FileBundleError)) throw error;
    console.error(`Migrate publications could not use a day's files: runId=${run.runId} from=${range.from} to=${range.to} detail=${error.detail}`);
    return { kind: "bundle-failed", error };
  }

  try {
    const manifest = new Map(bundle.manifest.map((entry) => [entry.artefactId.toLowerCase(), entry]));
    const plans = new Map(publications.map((publication) => [publication, mapPublication(publication, run.reference)]));
    const isDeferred = (publication: SourcePublication) =>
      !isLastTry && !manifest.has(publication.artefactId.toLowerCase()) && plans.get(publication)?.kind === "mapped";
    const notInManifest = publications.filter(isDeferred);
    const toMigrate = publications.filter((publication) => !isDeferred(publication));
    const missingDetail = isLastTry ? `not in the manifest for ${range.from} to ${range.to}` : undefined;
    const context = { runId: run.runId, bundle, reference: run.reference, isDryRun: run.isDryRun, missingDetail };
    let rangeTotals = totals;

    for (let start = 0; start < toMigrate.length; start += CHUNK_SIZE) {
      const chunk = toMigrate.slice(start, start + CHUNK_SIZE);
      const result = await migrateChunk(chunk, plans, manifest, context, run.shouldStop);
      await record(run.runId, result);
      rangeTotals = addResults(rangeTotals, withoutFailures(result));

      const stopped = (stopReason: StopReason): RangeOutcome => ({ kind: "migrated", totals: rangeTotals, notInManifest: [], stopReason });
      if (result.processed < chunk.length) return stopped(STOP_REASON.INTERRUPTED);
      if (isThresholdExceeded({ processedUsers: rangeTotals.processed, failedUsers: rangeTotals.thresholdFailures, isDryRun: run.isDryRun })) {
        return stopped(STOP_REASON.THRESHOLD_EXCEEDED);
      }
      await run.beat();
      if ((start + CHUNK_SIZE < toMigrate.length || notInManifest.length > 0) && run.shouldStop()) return stopped(STOP_REASON.INTERRUPTED);
      // Yield between chunks so page requests on this pod are not starved
      await new Promise((resolve) => setImmediate(resolve));
    }
    return { kind: "migrated", totals: rangeTotals, notInManifest };
  } finally {
    await bundle.dispose().catch((error: unknown) => console.error(`Migrate publications could not remove a day's files: error=${errorName(error)}`));
  }
}

async function migrateChunk(
  chunk: SourcePublication[],
  plans: Map<SourcePublication, MappingResult>,
  manifest: Map<string, ManifestEntry>,
  context: Omit<ArtefactContext, "existing" | "keyHolders">,
  shouldStop: () => boolean
): Promise<PublicationResult> {
  const chunkPlans = chunk.map((publication) => plans.get(publication) ?? mapPublication(publication, context.reference));
  const mapped = chunkPlans.flatMap((plan) => (plan.kind === "mapped" ? [plan.artefact] : []));
  const [existing, keyHolders] = await Promise.all([findExistingArtefacts(mapped.map(({ artefactId }) => artefactId)), findSupersedeKeyHolders(mapped)]);

  let result = emptyPublicationResult();
  for (const [index, publication] of chunk.entries()) {
    // Finish the current artefact, then stop: SIGTERM gives the pod a short grace period
    if (shouldStop()) break;
    const plan = chunkPlans[index];
    const outcome = await processArtefact(publication.artefactId, plan, manifest.get(publication.artefactId.toLowerCase()), {
      ...context,
      existing,
      keyHolders
    });
    // Two new OG CaTH artefacts with one supersede key in a chunk: the first holds the key, so the second is skipped
    if (plan.kind === "mapped" && outcome.artefact.kind === "migrated" && !keyHolders.has(supersedeKey(plan.artefact))) {
      keyHolders.set(supersedeKey(plan.artefact), plan.artefact.artefactId);
    }
    result = addOutcome(result, outcome);
    if (plan.kind === "mapped" && outcome.artefact.kind === "migrated") {
      result = { ...result, publications: [...result.publications, toRunPublication(plan.artefact)] };
    }
  }
  return result;
}

// Every artefact fails for the day's reason, except those left out on purpose, which never needed the files
async function failAll(
  run: RunContext,
  publications: SourcePublication[],
  totals: PublicationResult,
  reason: string,
  detail: string
): Promise<PublicationResult> {
  const result = publications.reduce((sum, publication) => {
    const plan = mapPublication(publication, run.reference);
    const outcome =
      plan.kind === "excluded" ? artefactExcluded(publication.artefactId, 0, plan) : artefactNotMigrated(publication.artefactId, 0, { reason, detail }, "");
    return addOutcome(sum, outcome);
  }, emptyPublicationResult());
  await record(run.runId, result);
  return addResults(totals, withoutFailures(result));
}

// Failures, notes and migrated publications are written as each chunk finishes; the run's totals keep only the failure count, so memory
// stays flat
function withoutFailures(result: PublicationResult): PublicationResult {
  return { ...result, failures: [], notes: [], publications: [] };
}

async function record(runId: string, result: PublicationResult): Promise<void> {
  await incrementTallies(runId, result.tallies, result.skips);
  await recordFailures(runId, result.failures);
  await recordNotes(runId, result.notes);
  await recordRunPublications(runId, result.publications);
}

async function finish(
  runId: string,
  run: MigrationRunRecord | null,
  totals: PublicationResult,
  outcome: { status: string; failureReason?: string }
): Promise<void> {
  try {
    const isFinishedHere = await finishRun(runId, outcome);
    if (isFinishedHere && run) {
      await logRunFinished(run, outcome, totals.tallies);
    }
    const summary = `runId=${runId} mode=${run?.mode} status=${outcome.status} reason=${outcome.failureReason ?? "none"} artefacts=${JSON.stringify(totals.tallies.ARTEFACT)} files=${JSON.stringify(totals.tallies.FILE)} bytesCopied=${totals.bytesCopied}`;
    // Collected by Application Insights; holds no case names or payload values
    if (outcome.status === "COMPLETED") console.info(`Migrate publications run finished: ${summary}`);
    else console.error(`Migrate publications run finished: ${summary}`);
  } catch (error) {
    console.error(`Migrate publications run could not be finished: runId=${runId} error=${errorName(error)}`);
  }
}

function toStopReason(error: unknown): StopReason {
  if (error instanceof RunStoppedError) return STOP_REASON.INTERRUPTED;
  if (error instanceof PublicationSourceUnavailableError) {
    return error.reason === "not-authorised"
      ? STOP_REASON.SOURCE_UNAUTHORISED
      : error.reason === "unexpected-response"
        ? STOP_REASON.UNEXPECTED_ERROR
        : STOP_REASON.SOURCE_UNAVAILABLE;
  }
  return STOP_REASON.UNEXPECTED_ERROR;
}

interface RunContext {
  runId: string;
  isDryRun: boolean;
  reference: PublicationReferenceData;
  shouldStop: () => boolean;
  beat: () => Promise<void>;
  signal: AbortSignal;
}

type RangeOutcome =
  | { kind: "migrated"; totals: PublicationResult; notInManifest: SourcePublication[]; stopReason?: StopReason }
  | { kind: "bundle-failed"; error: FileBundleError };

interface DayOutcome {
  totals: PublicationResult;
  isDayFailed: boolean;
  stopReason?: StopReason;
}
