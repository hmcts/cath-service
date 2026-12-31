import { RECORD_TYPE } from "../run/batch-tally.js";
import type { RunUserRecord, SkipCounts } from "../run/run-queries.js";
import { RUN_USER_OUTCOME } from "../users/run-user-report.js";
import type { AiUser } from "./ai-cath-source.js";
import { REVERSE_SKIP_REASON } from "./mapping.js";
import type { ReversePlan, WritePlan } from "./planning.js";
import type { WrittenCounts } from "./writer.js";

const MAX_CODE_LENGTH = 50;

// The OG CaTH dates a run sends, by name. Names, email and role are never compared or sent for a matched user
// (Decisions U11, U12), so these are the only details that can differ
export const REVERSE_DATE_FIELD = {
  LAST_SIGNED_IN_DATE: "LAST_SIGNED_IN_DATE",
  LAST_VERIFIED_DATE: "LAST_VERIFIED_DATE"
} as const;

// One row per AI CaTH user for the run's users Excel. Subscriptions and list types are never removed from OG CaTH
// (Decision U2), so those removed columns stay empty; only a language AI CaTH's choice drops is (Decision U21). This one
// is for a user with nothing to write
export function reportPlannedUser(user: AiUser, plan: Exclude<ReversePlan, WritePlan>): RunUserRecord {
  const report = emptyReport(user);
  if (plan.kind === "skip") return { ...report, reason: plan.reason, subscriptionsSkipped: plan.subscriptionCount };
  if (plan.kind === "fail") {
    return { ...report, outcome: RUN_USER_OUTCOME.FAILED, reason: plan.failure.reason, subscriptionsSkipped: plan.subscriptionCount };
  }
  return {
    ...report,
    ...splitSubscriptionSkips(plan.subscriptionSkips),
    ogUserId: plan.ogUserId,
    outcome: RUN_USER_OUTCOME.EXISTING,
    subscriptionsFailed: plan.subscriptionFailures.length,
    listTypesFailed: plan.listTypeFailures.length
  };
}

// A dry run's written counts are its prediction, so the same row says what would be created and added
export function reportWrittenUser(user: AiUser, plan: WritePlan, written: WrittenCounts): RunUserRecord {
  const userFailure = written.failures.find((failure) => failure.recordType === RECORD_TYPE.USER && failure.sourceId === plan.sourceId);
  const base: RunUserRecord = {
    ...emptyReport(user),
    ...splitSubscriptionSkips(written.skips.SUBSCRIPTION),
    ogUserId: written.ogUserId ?? null,
    subscriptionsAdded: written.tallies.SUBSCRIPTION.migrated,
    subscriptionsFailed: plan.subscriptionFailures.length,
    listTypesFailed: plan.listTypeFailures.length
  };
  if (userFailure) return { ...base, outcome: RUN_USER_OUTCOME.FAILED, reason: userFailure.reason };

  return {
    ...base,
    outcome: plan.create ? RUN_USER_OUTCOME.NEW : RUN_USER_OUTCOME.EXISTING,
    differingFields: toDateFields(plan),
    listTypesAdded: sorted(plan.addedListTypes?.listType ?? []),
    listLanguagesAdded: sorted(plan.addedListTypes?.listLanguage ?? []),
    listLanguagesRemoved: sorted(plan.removedListLanguages ?? [])
  };
}

// A user re-read just before writing and found gone from AI CaTH
export function reportUserNoLongerInAiCath(user: AiUser): RunUserRecord {
  return { ...emptyReport(user), reason: REVERSE_SKIP_REASON.NO_LONGER_IN_AI_CATH, subscriptionsSkipped: user.subscriptions.length };
}

function emptyReport(user: AiUser): RunUserRecord {
  return {
    ogUserId: null,
    aiUserId: user.userId,
    userProvenance: toCode(user.userProvenance),
    role: toCode(user.role),
    outcome: RUN_USER_OUTCOME.SKIPPED,
    reason: null,
    differingFields: [],
    subscriptionsAdded: 0,
    subscriptionsInAi: 0,
    subscriptionsSkipped: 0,
    subscriptionsFailed: 0,
    subscriptionsRemoved: 0,
    listTypesAdded: [],
    listLanguagesAdded: [],
    listTypesRemoved: [],
    listLanguagesRemoved: [],
    listTypesFailed: 0
  };
}

// subscriptions_in_ai holds those already in OG CaTH for a reverse run; every other skip reason is a skipped count
function splitSubscriptionSkips(skips: SkipCounts): { subscriptionsInAi: number; subscriptionsSkipped: number } {
  const alreadyInOgCath = skips[REVERSE_SKIP_REASON.ALREADY_IN_OG_CATH] ?? 0;
  const total = Object.values(skips).reduce((sum, count) => sum + count, 0);
  return { subscriptionsInAi: alreadyInOgCath, subscriptionsSkipped: total - alreadyInOgCath };
}

function toDateFields(plan: WritePlan): string[] {
  return [
    ...(plan.dates?.lastSignedInDate ? [REVERSE_DATE_FIELD.LAST_SIGNED_IN_DATE] : []),
    ...(plan.dates?.lastVerifiedDate ? [REVERSE_DATE_FIELD.LAST_VERIFIED_DATE] : [])
  ];
}

function sorted(values: string[]): string[] {
  return [...values].sort((a, b) => a.localeCompare(b));
}

function toCode(value: string): string | null {
  return value ? value.slice(0, MAX_CODE_LENGTH) : null;
}
