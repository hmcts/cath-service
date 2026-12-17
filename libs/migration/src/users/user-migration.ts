import {
  addCounts,
  addSkipCounts,
  type BatchResult,
  countUser,
  emptyCounts,
  RECORD_TYPE,
  sumSkipCounts,
  USER_RECORD_TYPES,
  type UserCounts
} from "../run/batch-tally.js";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import { errorName, executeRun, type RunPipeline, startRun } from "../run/run-executor.js";
import type { AcquireResult, RunMode } from "../run/run-lifecycle.js";
import type { NewFailure, NewRunUser, RunActor } from "../run/run-queries.js";
import { FAILURE_REASON, MIGRATED_SEARCH_TYPES, planUser, SKIP_REASON, subscriptionKey, type TargetSubscription, type UserPlan } from "./mapping.js";
import { parseUserMigrationOptions, toSourceFilter, type UserMigrationOptions } from "./options-validation.js";
import { loadReferenceData, type ReferenceData } from "./reference-data.js";
import { reportFailedWrite, reportMappedUser, reportUnmappedUser } from "./run-user-report.js";
import type { SourceUser } from "./source.js";
import { createUserSource } from "./source-factory.js";
import { countSource, findSourceUser } from "./source-selection.js";
import {
  type ExistingUsers,
  findExistingUsers,
  findListTypePreferences,
  findSubscriptionKeys,
  type ListTypePreferences,
  NO_LIST_TYPES,
  writeMigratedUser
} from "./target-queries.js";

export const USER_MIGRATION_AREA = "USERS";

const BATCH_SIZE = 100;

// Starts the run in this pod without awaiting it, so the request redirects straight away (PRG)
export async function startUserMigration(request: { mode: RunMode; options: UserMigrationOptions; actor: RunActor }): Promise<AcquireResult> {
  return startRun(
    { area: USER_MIGRATION_AREA, mode: request.mode, options: request.options, recordTypes: USER_RECORD_TYPES, actor: request.actor },
    USER_MIGRATION_PIPELINE
  );
}

export async function runUserMigration(runId: string): Promise<void> {
  return executeRun(runId, USER_MIGRATION_PIPELINE);
}

const USER_MIGRATION_PIPELINE: RunPipeline<SourceUser> = {
  logLabel: "Migrate users",
  prepare: async (run, { isDryRun, shouldStop }) => {
    const options = parseUserMigrationOptions(run.options);
    if (!options) throw new Error("Run options could not be read");

    const source = createUserSource();
    if (!source) throw new PipUnavailableError("not-configured");

    const users = selectUsers(await source.fetchUsers(toSourceFilter(options)), options);
    const counts = countSource(users);
    const reference = await loadReferenceData();

    return {
      sourceTotals: { [RECORD_TYPE.USER]: counts.users, [RECORD_TYPE.SUBSCRIPTION]: counts.subscriptions },
      batches: inBatches(users),
      processBatch: (batch) => migrateBatch(batch, reference, isDryRun, shouldStop)
    };
  }
};

async function* inBatches(users: SourceUser[]): AsyncGenerator<SourceUser[]> {
  for (let start = 0; start < users.length; start += BATCH_SIZE) {
    yield users.slice(start, start + BATCH_SIZE);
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
  const counted = (aiUserId: string, isUserCreated: boolean, created: number, removed: number, listTypesWritten: ListTypePreferences) => ({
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
      listTypesWritten,
      listTypeNameById: context.listTypeNameById
    })
  });

  // A dry run maps and plans every record exactly as a migration would, then writes nothing
  if (context.isDryRun) {
    return counted(
      existingUserId ?? plan.user.userId,
      !existingUserId,
      newSubscriptions.length,
      countRemovedSubscriptions(knownKeys, plan.ogSubscriptionKeys),
      planListTypes(plan, knownKeys, newSubscriptions)
    );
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
    return counted(result.userId, result.isUserCreated, result.subscriptionsCreated, result.subscriptionsRemoved, result.listTypes);
  } catch (error) {
    console.error(`Migrate users could not write a user: sourceId=${plan.sourceId} error=${errorName(error)}`);
    return userFailure(FAILURE_REASON.WRITE_FAILED);
  }
}

// The AI CaTH subscriptions a migration would remove because OG CaTH no longer has them, as writeMigratedUser does
function countRemovedSubscriptions(aiKeys: Set<string>, ogKeys: string[]): number {
  const kept = new Set(ogKeys);
  return [...aiKeys].filter((key) => MIGRATED_SEARCH_TYPES.includes(key.split("|")[0]) && !kept.has(key)).length;
}

// The list types a migration would store, as writeMigratedUser decides: none unless the user keeps or gains a court
function planListTypes(plan: Extract<UserPlan, { kind: "map" }>, aiKeys: Set<string>, newSubscriptions: TargetSubscription[]): ListTypePreferences {
  const kept = new Set(plan.ogSubscriptionKeys);
  const hasCourt =
    newSubscriptions.some((subscription) => subscription.searchType === "LOCATION_ID") ||
    [...aiKeys].some((key) => key.startsWith("LOCATION_ID|") && kept.has(key));
  return hasCourt ? { listTypeIds: plan.listTypeIds, listLanguage: plan.listLanguage } : NO_LIST_TYPES;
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
