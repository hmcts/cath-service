import { RECORD_TYPE, sumSkipCounts } from "../run/batch-tally.js";
import type { NewRunUser, RunUserRecord } from "../run/run-queries.js";
import type { UserPlan } from "./mapping.js";
import type { SourceUser } from "./source.js";
import type { ExistingUserDetails, ListTypePreferences } from "./target-queries.js";

const MAX_CODE_LENGTH = 50;

export const RUN_USER_OUTCOME = {
  NEW: "NEW",
  EXISTING: "EXISTING",
  SKIPPED: "SKIPPED",
  FAILED: "FAILED"
} as const;

// Which user details differ, never their values (Decision 14)
export const DIFFERING_FIELD = {
  EMAIL: "EMAIL",
  FIRST_NAME: "FIRST_NAME",
  SURNAME: "SURNAME",
  ROLE: "ROLE"
} as const;

// The migration updates these to match OG CaTH. Any other differing detail is left as it is
export const UPDATED_DETAIL_FIELDS: string[] = [DIFFERING_FIELD.FIRST_NAME, DIFFERING_FIELD.SURNAME, DIFFERING_FIELD.ROLE];

export function hasDetailsUpdated(user: RunUserRecord): boolean {
  return user.differingFields.some((field) => UPDATED_DETAIL_FIELDS.includes(field));
}

export function hasListPreferencesChanged(user: RunUserRecord): boolean {
  return [user.listTypesAdded, user.listTypesRemoved, user.listLanguagesAdded, user.listLanguagesRemoved].some((values) => values.length > 0);
}

// Whether a run updates, adds or removes anything for an existing user. An email that differs is left as it is, so it is
// not a change
export function isExistingUserChanged(user: RunUserRecord): boolean {
  return hasDetailsUpdated(user) || hasListPreferencesChanged(user) || user.subscriptionsAdded > 0 || user.subscriptionsRemoved > 0;
}

export function reportUnmappedUser(source: SourceUser, plan: Exclude<UserPlan, { kind: "map" }>): NewRunUser {
  return {
    ...emptyReport(source, plan.sourceId),
    outcome: plan.kind === "skip" ? RUN_USER_OUTCOME.SKIPPED : RUN_USER_OUTCOME.FAILED,
    reason: plan.kind === "skip" ? plan.reason : plan.failure.reason,
    subscriptionsSkipped: plan.subscriptionCount
  };
}

export function reportFailedWrite(source: SourceUser, plan: Extract<UserPlan, { kind: "map" }>, reason: string): NewRunUser {
  return {
    ...emptyReport(source, plan.sourceId),
    outcome: RUN_USER_OUTCOME.FAILED,
    reason,
    subscriptionsSkipped: plan.subscriptions.length + sumSkipCounts(plan.subscriptionSkips) + plan.subscriptionFailures
  };
}

export function reportMappedUser(source: SourceUser, plan: Extract<UserPlan, { kind: "map" }>, written: WrittenUser): NewRunUser {
  const preferences = written.preferences ?? { listTypeIds: [], listLanguage: [] };
  const addedListTypeIds = plan.listTypeIds.filter((id) => !preferences.listTypeIds.includes(id));
  const removedListTypeIds = preferences.listTypeIds.filter((id) => !plan.listTypeIds.includes(id));
  const toNames = (ids: number[]) => ids.map((id) => written.listTypeNameById.get(id) ?? String(id)).sort((a, b) => a.localeCompare(b));

  return {
    ...emptyReport(source, plan.sourceId),
    aiUserId: written.aiUserId,
    outcome: written.isUserCreated ? RUN_USER_OUTCOME.NEW : RUN_USER_OUTCOME.EXISTING,
    differingFields: written.details ? findDifferingFields(plan.user, written.details) : [],
    subscriptionsAdded: written.subscriptionsAdded,
    subscriptionsInAi: plan.subscriptions.length - written.subscriptionsAdded,
    subscriptionsSkipped: sumSkipCounts(plan.subscriptionSkips),
    subscriptionsFailed: plan.subscriptionFailures,
    subscriptionsRemoved: written.subscriptionsRemoved,
    listTypesAdded: toNames(addedListTypeIds),
    listLanguagesAdded: plan.listLanguage.filter((language) => !preferences.listLanguage.includes(language)).sort((a, b) => a.localeCompare(b)),
    listTypesRemoved: toNames(removedListTypeIds),
    listLanguagesRemoved: preferences.listLanguage.filter((language) => !plan.listLanguage.includes(language)).sort((a, b) => a.localeCompare(b)),
    listTypesFailed: plan.failures.filter((failure) => failure.recordType === RECORD_TYPE.LIST_TYPE).length
  };
}

function emptyReport(source: SourceUser, ogUserId: string): NewRunUser {
  return {
    ogUserId,
    aiUserId: null,
    userProvenance: toCode(source.userProvenance),
    role: toCode(source.roles),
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

function findDifferingFields(og: Extract<UserPlan, { kind: "map" }>["user"], ai: ExistingUserDetails): string[] {
  const checks: [string, boolean][] = [
    [DIFFERING_FIELD.EMAIL, sameText(og.email, ai.email, { ignoreCase: true })],
    [DIFFERING_FIELD.FIRST_NAME, sameText(og.firstName, ai.firstName)],
    [DIFFERING_FIELD.SURNAME, sameText(og.surname, ai.surname)],
    [DIFFERING_FIELD.ROLE, og.role === ai.role]
  ];
  return checks.filter(([, isSame]) => !isSame).map(([field]) => field);
}

function sameText(og: string | null, ai: string | null, { ignoreCase = false } = {}): boolean {
  const normalise = (value: string | null) => (ignoreCase ? (value ?? "").trim().toLowerCase() : (value ?? "").trim());
  return normalise(og) === normalise(ai);
}

function toCode(value: string | undefined): string | null {
  return value ? value.slice(0, MAX_CODE_LENGTH) : null;
}

export interface WrittenUser {
  aiUserId: string;
  isUserCreated: boolean;
  subscriptionsAdded: number;
  subscriptionsRemoved: number;
  details?: ExistingUserDetails;
  preferences?: ListTypePreferences;
  listTypeNameById: Map<number, string>;
}
