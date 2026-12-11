import { addCounts, countUser, emptyCounts, RECORD_TYPE, USER_RECORD_TYPES } from "../run/batch-tally.js";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import { type PipelineBatchResult, type RunPipeline, startRun, toStopReason } from "../run/run-executor.js";
import { type AcquireResult, type RunMode, STOP_REASON } from "../run/run-lifecycle.js";
import type { MigrationRunRecord, NewRunUser, RunActor } from "../run/run-queries.js";
import { RunStoppedError } from "../run/run-stopped-error.js";
import { type AiUser, countSelection, findAdminIdentity, findMediaSelectionPage, findSelectionPage, findUserForWrite } from "./ai-cath-source.js";
import { REVERSE_USER_MIGRATION_AREA } from "./area.js";
import { REVERSE_SKIP_REASON } from "./mapping.js";
import { buildOgCathIndex, type OgCathIndex } from "./og-cath-index.js";
import type { OgCathTarget } from "./og-cath-target.js";
import { parseReverseUserMigrationOptions, type ReverseUserMigrationOptions } from "./options-validation.js";
import { countPlanned, isMediaCreate, type PlanCounts, planReverseUser, type WritePlan } from "./planning.js";
import { loadReverseReferenceData, type ReverseReferenceData } from "./reference-data.js";
import { type MediaCreateRequester, resolveMediaCreateRequester } from "./requester.js";
import { reportPlannedUser, reportUserNoLongerInAiCath, reportWrittenUser } from "./run-user-report.js";
import { createOgCathTarget } from "./target-factory.js";
import { createPacer, writeUser } from "./writer.js";

const BATCH_SIZE = 100;

// Starts the run in this pod without awaiting it, so the request redirects straight away (PRG). A MIGRATE is only
// started by the confirm page after checkDryRunGate passes.
export async function startReverseUserMigration(request: { mode: RunMode; options: ReverseUserMigrationOptions; actor: RunActor }): Promise<AcquireResult> {
  return startRun(
    { area: REVERSE_USER_MIGRATION_AREA, mode: request.mode, options: request.options, recordTypes: USER_RECORD_TYPES, actor: request.actor },
    REVERSE_USER_MIGRATION_PIPELINE
  );
}

const REVERSE_USER_MIGRATION_PIPELINE: RunPipeline<AiUser> = {
  logLabel: "Reverse migrate users",
  prepare: async (run, { isDryRun, shouldStop }) => {
    const options = parseReverseUserMigrationOptions(run.options);
    if (!options) throw new Error("Run options could not be read");

    const target = createOgCathTarget();
    if (!target) throw new PipUnavailableError("not-configured");

    const counts = await countSelection(options);
    const reference = await loadReverseReferenceData();
    // The one OG CaTH read of the run: it decides who is created, what is added, and who the requester is
    const index = buildOgCathIndex(await target.readAll());
    const requester = await checkRequester(run, options, index, reference);
    const context: BatchContext = { target, index, reference, requester, isDryRun, shouldStop, pace: createPacer() };

    return {
      sourceTotals: { [RECORD_TYPE.USER]: counts.users, [RECORD_TYPE.SUBSCRIPTION]: counts.subscriptions },
      batches: pages((after) => findSelectionPage(options, after, BATCH_SIZE)),
      processBatch: (batch) => processBatch(batch, context)
    };
  }
};

// Before any write, a dry run included: when the selection plans a PI_AAD create, the admin who started the run must be
// an OG CaTH admin, whose OG CaTH user ID is then the create's x-requester-id (hmcts/pip-account-management#653).
// Without a PI_AAD create, no requester is needed and the run goes on whoever started it.
async function checkRequester(
  run: MigrationRunRecord,
  options: ReverseUserMigrationOptions,
  index: OgCathIndex,
  reference: ReverseReferenceData
): Promise<MediaCreateRequester> {
  const requester = resolveMediaCreateRequester(await findAdminIdentity(run.startedByUserId), index);
  if (requester.kind === "og-admin") return requester;

  for await (const page of pages((after) => findMediaSelectionPage(options, after, BATCH_SIZE))) {
    if (page.some((user) => isMediaCreate(planReverseUser(user, index, reference)))) {
      throw new RunStoppedError(STOP_REASON.REQUESTER_NOT_OG_ADMIN);
    }
  }
  return requester;
}

async function* pages(readPage: (afterUserId: string | undefined) => Promise<AiUser[]>): AsyncGenerator<AiUser[]> {
  let afterUserId: string | undefined;
  for (;;) {
    const page = await readPage(afterUserId);
    if (page.length === 0) return;
    yield page;
    if (page.length < BATCH_SIZE) return;
    afterUserId = page[page.length - 1].userId;
  }
}

// Writes one user at a time, checking the stop signal and the lock between users. When the run has to stop part-way,
// the users already written are tallied and the user in flight is not: its next run's read decides what landed.
async function processBatch(batch: AiUser[], context: BatchContext): Promise<PipelineBatchResult> {
  const settled: SettledUser[] = [];
  let stopReason: PipelineBatchResult["stopReason"];

  for (const user of batch) {
    if (context.shouldStop()) break;
    try {
      settled.push(await settleUser(user, context));
    } catch (error) {
      if (!(error instanceof PipUnavailableError || error instanceof RunStoppedError)) throw error;
      stopReason = toStopReason(error);
      break;
    }
  }

  return {
    ...settled.reduce((total, { counts }) => addCounts(total, counts), emptyCounts()),
    failures: settled.flatMap(({ counts }) => counts.failures),
    users: settled.map(({ user }) => user),
    processed: settled.length,
    ...(stopReason ? { stopReason } : {})
  };
}

async function settleUser(user: AiUser, context: BatchContext): Promise<SettledUser> {
  const plan = planReverseUser(user, context.index, context.reference);
  if (plan.kind !== "write") return { counts: countPlanned(plan), user: reportPlannedUser(user, plan) };
  if (context.isDryRun) return settleWrite(user, plan, context);

  // Re-read just before writing, so a user deleted from AI CaTH mid-run is not recreated, and the plan is rebuilt
  // from what AI CaTH holds now
  const current = await findUserForWrite(user.userId);
  if (!current) {
    return {
      counts: {
        ...countUser(
          { kind: "skipped", reason: REVERSE_SKIP_REASON.NO_LONGER_IN_AI_CATH },
          { skips: { [REVERSE_SKIP_REASON.NO_LONGER_IN_AI_CATH]: user.subscriptions.length } }
        ),
        failures: []
      },
      user: reportUserNoLongerInAiCath(user)
    };
  }

  const currentPlan = planReverseUser(current, context.index, context.reference);
  if (currentPlan.kind !== "write") return { counts: countPlanned(currentPlan), user: reportPlannedUser(current, currentPlan) };
  return settleWrite(current, currentPlan, context);
}

async function settleWrite(user: AiUser, plan: WritePlan, context: BatchContext): Promise<SettledUser> {
  const counts = await writeUser(plan, context);
  return { counts, user: reportWrittenUser(user, plan, counts) };
}

interface BatchContext {
  target: OgCathTarget;
  index: OgCathIndex;
  reference: ReverseReferenceData;
  requester: MediaCreateRequester;
  isDryRun: boolean;
  shouldStop: () => boolean;
  pace: () => Promise<void>;
}

interface SettledUser {
  counts: PlanCounts;
  user: NewRunUser;
}
