import type { NewFailure, SkipCounts } from "../run/run-queries.js";
import type { ReferenceData } from "./reference-data.js";
import type { SourceSubscription, SourceSubscriptionListType, SourceUser } from "./source.js";

// The agreed mapping tables (plan.md section 2). A refinement change is a one-line edit here.

export const RECORD_TYPE = {
  USER: "USER",
  SUBSCRIPTION: "SUBSCRIPTION",
  LIST_TYPE: "LIST_TYPE"
} as const;

export const FAILURE_REASON = {
  UNMAPPED_ROLE: "UNMAPPED_ROLE",
  UNMAPPED_PROVENANCE: "UNMAPPED_PROVENANCE",
  USER_INVALID: "USER_INVALID",
  USER_ID_CONFLICT: "USER_ID_CONFLICT",
  LOCATION_NOT_FOUND: "LOCATION_NOT_FOUND",
  UNMAPPED_SEARCH_TYPE: "UNMAPPED_SEARCH_TYPE",
  SUBSCRIPTION_INVALID: "SUBSCRIPTION_INVALID",
  LIST_TYPE_NOT_FOUND: "LIST_TYPE_NOT_FOUND",
  UNMAPPED_LANGUAGE: "UNMAPPED_LANGUAGE",
  WRITE_FAILED: "WRITE_FAILED"
} as const;

// Every skipped user and subscription is counted under exactly one of these, in this display order
export const SKIP_REASON = {
  THIRD_PARTY: "THIRD_PARTY",
  ALREADY_IN_AI_CATH: "ALREADY_IN_AI_CATH",
  NON_EMAIL_CHANNEL: "NON_EMAIL_CHANNEL",
  DUPLICATE_IN_OG_CATH: "DUPLICATE_IN_OG_CATH",
  USER_NOT_MIGRATED: "USER_NOT_MIGRATED"
} as const;

// AI CaTH has no super admin role, so INTERNAL_SUPER_ADMIN_* fail rather than silently change privilege
const ROLE_MAP: Record<string, string> = {
  VERIFIED: "VERIFIED",
  SYSTEM_ADMIN: "SYSTEM_ADMIN",
  INTERNAL_ADMIN_CTSC: "INTERNAL_ADMIN_CTSC",
  INTERNAL_ADMIN_LOCAL: "INTERNAL_ADMIN_LOCAL"
};

// AI CaTH models third parties separately (libs/third-party-user), so they are skipped and counted
const THIRD_PARTY_PROVENANCE = "THIRD_PARTY";
const THIRD_PARTY_ROLES = new Set([
  "GENERAL_THIRD_PARTY",
  "VERIFIED_THIRD_PARTY_CRIME",
  "VERIFIED_THIRD_PARTY_CFT",
  "VERIFIED_THIRD_PARTY_PRESS",
  "VERIFIED_THIRD_PARTY_CRIME_CFT",
  "VERIFIED_THIRD_PARTY_CRIME_PRESS",
  "VERIFIED_THIRD_PARTY_CFT_PRESS",
  "VERIFIED_THIRD_PARTY_ALL"
]);

// SSO admins are migrated with their OG role so their subscriptions carry over; AI CaTH resets it from SSO groups at sign-in
const PROVENANCE_MAP: Record<string, string> = {
  PI_AAD: "PI_AAD",
  CFT_IDAM: "CFT_IDAM",
  CRIME_IDAM: "CRIME_IDAM",
  SSO: "SSO"
};

// LIST_TYPE has no AI CaTH equivalent (Decision 8a)
const SEARCH_TYPE_MAP: Record<string, string> = {
  LOCATION_ID: "LOCATION_ID",
  CASE_NUMBER: "CASE_NUMBER",
  CASE_NAME: "CASE_NAME"
};

// The subscriptions a re-run keeps in step with OG CaTH; other AI CaTH search types (CASE_ID, CASE_URN) never come from it
export const MIGRATED_SEARCH_TYPES: string[] = Object.values(SEARCH_TYPE_MAP);

// AI CaTH's subscription has no channel column, so only email subscriptions move (Decision 8b)
const MIGRATED_CHANNELS = new Set(["EMAIL"]);

const LANGUAGE_MAP: Record<string, string> = {
  ENGLISH: "ENGLISH",
  WELSH: "WELSH"
};

const MAX_COLUMN_LENGTH = 255;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCATION_ID = /^\d{1,9}$/;

export function planUser(source: SourceUser, reference: ReferenceData): UserPlan {
  const sourceId = sourceIdOf(source);
  const subscriptions = source.subscriptions ?? [];
  const user = mapUser(source);

  if (user.kind === "skip") {
    return { kind: "skip", reason: user.reason, sourceId, subscriptionCount: subscriptions.length };
  }
  if (user.kind === "fail") {
    return {
      kind: "fail",
      sourceId,
      subscriptionCount: subscriptions.length,
      failure: { recordType: RECORD_TYPE.USER, sourceId, reason: user.reason, detail: user.detail }
    };
  }

  const mappedSubscriptions: TargetSubscription[] = [];
  const failures: NewFailure[] = [];
  const seen = new Set<string>();
  const subscriptionSkips: SkipCounts = {};
  const skip = (reason: SkipReason) => {
    subscriptionSkips[reason] = (subscriptionSkips[reason] ?? 0) + 1;
  };

  for (const subscription of subscriptions) {
    const mapped = mapSubscription(subscription, reference);
    if (mapped.kind === "fail") {
      failures.push({
        recordType: RECORD_TYPE.SUBSCRIPTION,
        sourceId: `${subscription.searchType ?? ""}:${subscription.searchValue ?? ""}`.slice(0, MAX_COLUMN_LENGTH),
        parentSourceId: sourceId,
        reason: mapped.reason
      });
      continue;
    }
    if (mapped.kind === "skip") {
      skip(mapped.reason);
      continue;
    }
    const key = subscriptionKey(mapped.subscription);
    if (seen.has(key)) {
      skip(SKIP_REASON.DUPLICATE_IN_OG_CATH);
      continue;
    }
    seen.add(key);
    mappedSubscriptions.push(mapped.subscription);
  }

  const listTypes = mapListTypePreferences(source.subscriptionListType, reference);
  for (const { value, reason } of listTypes.failures) {
    failures.push({ recordType: RECORD_TYPE.LIST_TYPE, sourceId: value.slice(0, MAX_COLUMN_LENGTH), parentSourceId: sourceId, reason });
  }

  return {
    kind: "map",
    sourceId,
    user: user.user,
    subscriptions: mappedSubscriptions,
    ogSubscriptionKeys: findOgSubscriptionKeys(subscriptions),
    subscriptionSkips,
    subscriptionFailures: failures.filter((failure) => failure.recordType === RECORD_TYPE.SUBSCRIPTION).length,
    failures,
    listTypeIds: listTypes.listTypeIds,
    listLanguage: listTypes.listLanguage
  };
}

export function mapUser(source: SourceUser): UserMapping {
  const role = source.roles ?? "";
  if (source.userProvenance === THIRD_PARTY_PROVENANCE || THIRD_PARTY_ROLES.has(role)) {
    return { kind: "skip", reason: SKIP_REASON.THIRD_PARTY };
  }

  const mappedRole = ROLE_MAP[role];
  if (!mappedRole) {
    return { kind: "fail", reason: FAILURE_REASON.UNMAPPED_ROLE, detail: role ? `role ${role}` : "no role" };
  }

  const provenance = PROVENANCE_MAP[source.userProvenance ?? ""];
  if (!provenance) {
    return {
      kind: "fail",
      reason: FAILURE_REASON.UNMAPPED_PROVENANCE,
      detail: source.userProvenance ? `provenance ${source.userProvenance}` : "no provenance"
    };
  }

  const email = source.email?.trim() ?? "";
  const invalidField = findInvalidUserField(source, email);
  if (invalidField) {
    return { kind: "fail", reason: FAILURE_REASON.USER_INVALID, detail: invalidField };
  }

  // Left out when OG CaTH has no valid date, so the column's now() default applies
  const createdDate = toDate(source.createdDate);
  const lastVerifiedDate = toDate(source.lastVerifiedDate);

  return {
    kind: "map",
    user: {
      userId: (source.userId as string).toLowerCase(),
      email,
      firstName: source.forenames?.trim() || null,
      surname: source.surname?.trim() || null,
      userProvenance: provenance,
      userProvenanceId: source.provenanceUserId,
      role: mappedRole,
      lastSignedInDate: toDate(source.lastSignedInDate),
      ...(createdDate && { createdDate }),
      ...(lastVerifiedDate && { lastVerifiedDate })
    }
  };
}

export function mapSubscription(subscription: SourceSubscription, reference: ReferenceData): SubscriptionMapping {
  if (!MIGRATED_CHANNELS.has(subscription.channel)) {
    return { kind: "skip", reason: SKIP_REASON.NON_EMAIL_CHANNEL };
  }

  const searchType = SEARCH_TYPE_MAP[subscription.searchType];
  if (!searchType) {
    return { kind: "fail", reason: FAILURE_REASON.UNMAPPED_SEARCH_TYPE };
  }

  const searchValue = subscription.searchValue?.trim() ?? "";
  if (!searchValue) {
    return { kind: "fail", reason: FAILURE_REASON.SUBSCRIPTION_INVALID };
  }

  const dates = toSubscriptionDates(subscription);

  // Location IDs are the same in both systems (Decision 12), so a missing one fails and is never remapped
  if (searchType === "LOCATION_ID") {
    const locationId = LOCATION_ID.test(searchValue) ? Number(searchValue) : Number.NaN;
    if (!reference.locationIds.has(locationId)) {
      return { kind: "fail", reason: FAILURE_REASON.LOCATION_NOT_FOUND };
    }
    return { kind: "map", subscription: { searchType, searchValue: String(locationId), caseName: null, caseNumber: null, ...dates } };
  }

  return {
    kind: "map",
    subscription: {
      searchType,
      searchValue,
      caseName: subscription.caseName?.trim() || null,
      caseNumber: subscription.caseNumber?.trim() || null,
      ...dates
    }
  };
}

// An unknown or soft-deleted list type, or an unknown language, fails on its own; the rest are still merged
export function mapListTypePreferences(preferences: SourceSubscriptionListType | null | undefined, reference: ReferenceData): ListTypeMapping {
  const failures: ListTypeMapping["failures"] = [];
  const listTypeIds = new Set<number>();
  const listLanguage = new Set<string>();

  for (const name of preferences?.listType ?? []) {
    const id = reference.listTypeIdByName.get(name);
    if (id === undefined) failures.push({ value: name, reason: FAILURE_REASON.LIST_TYPE_NOT_FOUND });
    else listTypeIds.add(id);
  }

  for (const language of preferences?.listLanguage ?? []) {
    const mapped = LANGUAGE_MAP[language];
    if (mapped === undefined) failures.push({ value: language, reason: FAILURE_REASON.UNMAPPED_LANGUAGE });
    else listLanguage.add(mapped);
  }

  return { listTypeIds: [...listTypeIds], listLanguage: [...listLanguage], failures };
}

export function subscriptionKey(subscription: Pick<TargetSubscription, "searchType" | "searchValue">): string {
  return `${subscription.searchType}|${subscription.searchValue}`;
}

// Every OG CaTH email subscription an AI CaTH one could match, including those that fail to map (a location missing
// from AI CaTH), so a re-run never removes an AI CaTH subscription that OG CaTH still has
function findOgSubscriptionKeys(subscriptions: SourceSubscription[]): string[] {
  const keys = subscriptions.flatMap((subscription) => {
    const searchType = SEARCH_TYPE_MAP[subscription.searchType];
    const searchValue = subscription.searchValue?.trim() ?? "";
    if (!MIGRATED_CHANNELS.has(subscription.channel) || !searchType || !searchValue) return [];
    const value = searchType === "LOCATION_ID" && LOCATION_ID.test(searchValue) ? String(Number(searchValue)) : searchValue;
    return [subscriptionKey({ searchType, searchValue: value })];
  });
  return [...new Set(keys)];
}

function sourceIdOf(source: SourceUser): string {
  return (source.userId || source.provenanceUserId || "").slice(0, MAX_COLUMN_LENGTH);
}

function findInvalidUserField(source: SourceUser, email: string): string | undefined {
  if (!source.userId || !UUID.test(source.userId)) return "missing or invalid userId";
  if (!source.provenanceUserId?.trim()) return "missing provenanceUserId";
  if (source.provenanceUserId.length > MAX_COLUMN_LENGTH) return "provenanceUserId too long";
  if (!email) return "missing email";
  if (email.length > MAX_COLUMN_LENGTH) return "email too long";
  if ((source.forenames?.length ?? 0) > MAX_COLUMN_LENGTH || (source.surname?.length ?? 0) > MAX_COLUMN_LENGTH) return "name too long";
  return undefined;
}

// pip sets lastUpdatedDate to createdDate on create and never changes it, so an OG row without one takes its created
// date. A date OG CaTH has no valid value for is left out, so the column's now() default applies
function toSubscriptionDates(subscription: SourceSubscription): Pick<TargetSubscription, "dateAdded" | "lastUpdatedDate"> {
  const dateAdded = toDate(subscription.createdDate);
  const lastUpdatedDate = toDate(subscription.lastUpdatedDate) ?? dateAdded;
  return { ...(dateAdded && { dateAdded }), ...(lastUpdatedDate && { lastUpdatedDate }) };
}

function toDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface TargetUser {
  userId: string;
  email: string;
  firstName: string | null;
  surname: string | null;
  userProvenance: string;
  userProvenanceId: string;
  role: string;
  lastSignedInDate: Date | null;
  createdDate?: Date;
  lastVerifiedDate?: Date;
}

export interface TargetSubscription {
  searchType: string;
  searchValue: string;
  caseName: string | null;
  caseNumber: string | null;
  dateAdded?: Date;
  lastUpdatedDate?: Date;
}

export type SkipReason = (typeof SKIP_REASON)[keyof typeof SKIP_REASON];

export type UserMapping = { kind: "skip"; reason: SkipReason } | { kind: "fail"; reason: string; detail?: string } | { kind: "map"; user: TargetUser };

export type SubscriptionMapping = { kind: "skip"; reason: SkipReason } | { kind: "fail"; reason: string } | { kind: "map"; subscription: TargetSubscription };

export interface ListTypeMapping {
  listTypeIds: number[];
  listLanguage: string[];
  failures: { value: string; reason: string }[];
}

export type UserPlan =
  | { kind: "skip"; reason: SkipReason; sourceId: string; subscriptionCount: number }
  | { kind: "fail"; sourceId: string; subscriptionCount: number; failure: NewFailure }
  | {
      kind: "map";
      sourceId: string;
      user: TargetUser;
      subscriptions: TargetSubscription[];
      ogSubscriptionKeys: string[];
      subscriptionSkips: SkipCounts;
      subscriptionFailures: number;
      failures: NewFailure[];
      listTypeIds: number[];
      listLanguage: string[];
    };
