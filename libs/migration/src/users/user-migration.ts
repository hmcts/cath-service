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
  type NewFailure,
  type NewRunUser,
  type RunActor,
  recordFailures,
  recordHeartbeat,
  recordRunUsers,
  setSourceTotals
} from "../run/run-queries.js";
import {
  addCounts,
  addSkipCounts,
  addTallies,
  type BatchResult,
  countUser,
  emptyCounts,
  emptyTallies,
  sumSkipCounts,
  USER_RECORD_TYPES,
  type UserCounts,
  type UserTallies
} from "./batch-tally.js";
import { FAILURE_REASON, MIGRATED_SEARCH_TYPES, planUser, RECORD_TYPE, SKIP_REASON, subscriptionKey, type UserPlan } from "./mapping.js";
import { parseUserMigrationOptions, toSourceFilter, type UserMigrationOptions } from "./options-validation.js";
import { loadReferenceData, type ReferenceData } from "./reference-data.js";
import { reportFailedWrite, reportMappedUser, reportUnmappedUser } from "./run-user-report.js";
import { SourceUnavailableError, type SourceUser } from "./source.js";
import { createUserSource } from "./source-factory.js";
import { countSource, findSourceUser } from "./source-selection.js";
import {
  type ExistingUsers,
  findExistingUsers,
  findListTypePreferences,
  findSubscriptionKeys,
  type ListTypePreferences,
  writeMigratedUser
} from "./target-queries.js";

export const USER_MIGRATION_AREA = "USERS";

const BATCH_SIZE = 100;

// Starts the run in this pod without awaiting it, so the request redirects straight away (PRG)
export async function startUserMigration(request: { mode: RunMode; options: UserMigrationOptions; actor: RunActor }): Promise<AcquireResult> {
  const result = await acquireRun({
    area: USER_MIGRATION_AREA,
    mode: request.mode,
    options: request.options,
    recordTypes: USER_RECORD_TYPES,
    actor: request.actor
  });
  if (result.kind === "acquired") {
    runUserMigration(result.runId).catch((error) => console.error(`Migrate users run crashed: runId=${result.runId} error=${errorName(error)}`));
  }
  return result;
}

// Independent of Express, so a cron job could run QUEUED runs through the same function if web pods prove too short-lived
// The signal lets a caller that owns the process (the scheduled job's SIGTERM) stop a run it started before it was tracked
export async function runUserMigration(runId: string, signal?: AbortSignal): Promise<void> {
  const handle = trackRun(runId);
  // Once another pod has recovered this run as stale, its lock is gone and a second run may start, so stop writing
  let hasLostLock = false;
  const beat = async () => {
    if (!(await recordHeartbeat(runId))) hasLostLock = true;
  };
  const shouldStop = () => hasLostLock || handle.isStopRequested() || signal?.aborted === true;
  const heartbeat = setInterval(() => beat().catch(() => undefined), HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();

  let run: MigrationRunRecord | null = null;
  let totals = emptyTallies();
  let hasFailures = false;
  let stopReason: StopReason | undefined;

  try {
    run = await findRunById(runId);
    const options = run ? parseUserMigrationOptions(run.options) : undefined;
    if (!run || !options) throw new Error("Run or its options could not be read");

    const source = createUserSource();
    if (!source) throw new SourceUnavailableError("not-configured");
    if (shouldStop()) {
      stopReason = STOP_REASON.INTERRUPTED;
      return;
    }

    const users = selectUsers(await source.fetchUsers(toSourceFilter(options)), options);
    // The fetch can outlast the stale-run window, so check the lock before writing anything
    await beat();
    if (shouldStop()) {
      stopReason = STOP_REASON.INTERRUPTED;
      return;
    }
    const counts = countSource(users);
    await setSourceTotals(runId, { [RECORD_TYPE.USER]: counts.users, [RECORD_TYPE.SUBSCRIPTION]: counts.subscriptions });

    const isDryRun = run.mode !== RUN_MODE.MIGRATE;
    const reference = await loadReferenceData();
    let processedUsers = 0;

    for (let start = 0; start < users.length; start += BATCH_SIZE) {
      const batch = users.slice(start, start + BATCH_SIZE);
      const result = await migrateBatch(batch, reference, isDryRun, shouldStop);

      await incrementTallies(runId, result.tallies, result.skips);
      await recordFailures(runId, result.failures);
      await recordRunUsers(runId, result.users);
      totals = addTallies(totals, result.tallies);
      hasFailures = hasFailures || result.failures.length > 0;
      processedUsers += result.processed;

      if (result.processed < batch.length) {
        stopReason = STOP_REASON.INTERRUPTED;
        break;
      }
      if (isThresholdExceeded({ processedUsers, failedUsers: totals.USER.failed, isDryRun })) {
        stopReason = STOP_REASON.THRESHOLD_EXCEEDED;
        break;
      }
      await beat();
      const hasMoreUsers = start + BATCH_SIZE < users.length;
      if (hasMoreUsers && shouldStop()) {
        stopReason = STOP_REASON.INTERRUPTED;
        break;
      }
      // Yield between batches so page requests on this pod are not starved
      await new Promise((resolve) => setImmediate(resolve));
    }
  } catch (error) {
    stopReason = toStopReason(error);
    console.error(`Migrate users run stopped: runId=${runId} reason=${stopReason} error=${errorName(error)}`);
  } finally {
    clearInterval(heartbeat);
    if (hasLostLock) console.error(`Migrate users run lost its lock and stopped: runId=${runId}`);
    await finish(runId, run, totals, deriveFinalStatus({ hasFailures, stopReason }));
    handle.release();
  }
}

function selectUsers(users: SourceUser[], options: UserMigrationOptions): SourceUser[] {
  if (options.scope !== "INDIVIDUAL") return users;
  const match = findSourceUser(users, options.query);
  return match.kind === "found" ? [match.user] : [];
}

async function migrateBatch(batch: SourceUser[], reference: ReferenceData, isDryRun: boolean, shouldStop: () => boolean): Promise<BatchResult> {
  const plans = batch.map((user) => planUser(user, reference));
  const mapped = plans.flatMap((plan) => (plan.kind === "map" ? [plan] : []));
  const existing = await findExistingUsers(
    mapped.map((plan) => plan.user.userProvenanceId),
    mapped.map((plan) => plan.user.userId)
  );
  const existingUserIds = [...existing.userIdByProvenanceId.values()];
  const [subscriptionKeys, preferences] = await Promise.all([findSubscriptionKeys(existingUserIds), findListTypePreferences(existingUserIds)]);
  const context: PlanContext = { existing, subscriptionKeys, preferences, listTypeNameById: invert(reference.listTypeIdByName), isDryRun };

  let counts = emptyCounts();
  const failures: NewFailure[] = [];
  const users: NewRunUser[] = [];
  let processed = 0;

  for (const [index, plan] of plans.entries()) {
    if (shouldStop()) break;
    const outcome = await applyPlan(batch[index], plan, context);
    counts = addCounts(counts, outcome);
    failures.push(...outcome.failures);
    users.push(outcome.user);
    processed++;
  }

  return { ...counts, failures, users, processed };
}

async function applyPlan(source: SourceUser, plan: UserPlan, context: PlanContext): Promise<PlanOutcome> {
  if (plan.kind === "skip") {
    return {
      ...countUser({ kind: "skipped", reason: plan.reason }, { skips: { [plan.reason]: plan.subscriptionCount } }),
      failures: [],
      user: reportUnmappedUser(source, plan)
    };
  }
  if (plan.kind === "fail") {
    return {
      ...countUser({ kind: "failed" }, { skips: { [SKIP_REASON.USER_NOT_MIGRATED]: plan.subscriptionCount } }),
      failures: [plan.failure],
      user: reportUnmappedUser(source, plan)
    };
  }

  const subscriptionCount = plan.subscriptions.length + sumSkipCounts(plan.subscriptionSkips) + plan.subscriptionFailures;
  const userFailure = (reason: string) => ({
    ...countUser({ kind: "failed" }, { skips: { [SKIP_REASON.USER_NOT_MIGRATED]: subscriptionCount } }),
    failures: [{ recordType: RECORD_TYPE.USER, sourceId: plan.sourceId, reason }],
    user: reportFailedWrite(source, plan, reason)
  });

  const existingUserId = context.existing.userIdByProvenanceId.get(plan.user.userProvenanceId);
  if (!existingUserId && context.existing.takenUserIds.has(plan.user.userId)) {
    return userFailure(FAILURE_REASON.USER_ID_CONFLICT);
  }

  const knownKeys = existingUserId ? (context.subscriptionKeys.get(existingUserId) ?? new Set<string>()) : new Set<string>();
  const newSubscriptions = plan.subscriptions.filter((subscription) => !knownKeys.has(subscriptionKey(subscription)));
  // A mapped subscription not created was already in AI CaTH: its key was known, or createMany skipped it as a duplicate
  const counted = (aiUserId: string, isUserCreated: boolean, created: number, removed: number) => ({
    ...countUser(isUserCreated ? { kind: "migrated" } : { kind: "skipped", reason: SKIP_REASON.ALREADY_IN_AI_CATH }, {
      migrated: created,
      failed: plan.subscriptionFailures,
      skips: addSkipCounts(plan.subscriptionSkips, { [SKIP_REASON.ALREADY_IN_AI_CATH]: plan.subscriptions.length - created })
    }),
    failures: plan.failures,
    user: reportMappedUser(source, plan, {
      aiUserId,
      isUserCreated,
      subscriptionsAdded: created,
      subscriptionsRemoved: removed,
      details: context.existing.detailsByUserId.get(aiUserId),
      preferences: context.preferences.get(aiUserId),
      listTypeNameById: context.listTypeNameById
    })
  });

  // A dry run maps and plans every record exactly as a migration would, then writes nothing
  if (context.isDryRun) {
    return counted(existingUserId ?? plan.user.userId, !existingUserId, newSubscriptions.length, countRemovedSubscriptions(knownKeys, plan.ogSubscriptionKeys));
  }

  try {
    const result = await writeMigratedUser({
      user: plan.user,
      existingUserId,
      subscriptions: newSubscriptions,
      ogSubscriptionKeys: plan.ogSubscriptionKeys,
      listTypeIds: plan.listTypeIds,
      listLanguage: plan.listLanguage
    });
    if (result.kind === "user-id-conflict") return userFailure(FAILURE_REASON.USER_ID_CONFLICT);
    return counted(result.userId, result.isUserCreated, result.subscriptionsCreated, result.subscriptionsRemoved);
  } catch (error) {
    console.error(`Migrate users could not write a user: sourceId=${plan.sourceId} error=${errorName(error)}`);
    return userFailure(FAILURE_REASON.WRITE_FAILED);
  }
}

async function finish(runId: string, run: MigrationRunRecord | null, totals: UserTallies, outcome: { status: string; failureReason?: string }): Promise<void> {
  try {
    const isFinishedHere = await finishRun(runId, outcome);
    if (isFinishedHere && run) {
      await logRunFinished(run, outcome, totals);
    }
    const summary = `runId=${runId} mode=${run?.mode} status=${outcome.status} reason=${outcome.failureReason ?? "none"} users=${JSON.stringify(totals.USER)} subscriptions=${JSON.stringify(totals.SUBSCRIPTION)}`;
    // Collected by Application Insights; holds no PII (Decision 3)
    if (outcome.status === "COMPLETED") console.info(`Migrate users run finished: ${summary}`);
    else console.error(`Migrate users run finished: ${summary}`);
  } catch (error) {
    console.error(`Migrate users run could not be finished: runId=${runId} error=${errorName(error)}`);
  }
}

function toStopReason(error: unknown): StopReason {
  if (error instanceof SourceUnavailableError) {
    return error.reason === "not-authorised"
      ? STOP_REASON.SOURCE_UNAUTHORISED
      : error.reason === "unexpected-response"
        ? STOP_REASON.UNEXPECTED_ERROR
        : STOP_REASON.SOURCE_UNAVAILABLE;
  }
  return STOP_REASON.UNEXPECTED_ERROR;
}

// Error messages can carry record values, so only the error's type is logged
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

// The AI CaTH subscriptions a migration would remove because OG CaTH no longer has them, as writeMigratedUser does
function countRemovedSubscriptions(aiKeys: Set<string>, ogKeys: string[]): number {
  const kept = new Set(ogKeys);
  return [...aiKeys].filter((key) => MIGRATED_SEARCH_TYPES.includes(key.split("|")[0]) && !kept.has(key)).length;
}

function invert(idByName: Map<string, number>): Map<number, string> {
  return new Map([...idByName].map(([name, id]) => [id, name]));
}

interface PlanContext {
  existing: ExistingUsers;
  subscriptionKeys: Map<string, Set<string>>;
  preferences: Map<string, ListTypePreferences>;
  listTypeNameById: Map<number, string>;
  isDryRun: boolean;
}

type PlanOutcome = UserCounts & { failures: NewFailure[]; user: NewRunUser };
