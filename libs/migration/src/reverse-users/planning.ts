import { countUser, RECORD_TYPE, type UserCounts } from "../run/batch-tally.js";
import type { NewFailure, SkipCounts } from "../run/run-queries.js";
import type { AiUser } from "./ai-cath-source.js";
import {
  type MappedSubscription,
  MEDIA_PROVENANCE,
  mapAiUserIdentity,
  REVERSE_FAILURE_REASON,
  REVERSE_SKIP_REASON,
  subscriptionKey,
  toPipListTypes,
  toPipSubscription,
  toPiUserCreate
} from "./mapping.js";
import { findOgUsers, type OgCathIndex, type OgIndexEntry } from "./og-cath-index.js";
import type { OgListTypes, OgUserCreate, OgUserDates } from "./og-cath-target.js";
import type { ReverseReferenceData } from "./reference-data.js";

// OG CaTH returns whole seconds in UTC (model/account/PiUser.java:99), so a minute absorbs the round trip and a user
// does not differ forever
const DATE_TOLERANCE_MS = 60_000;
const MAX_COLUMN_LENGTH = 255;

// Missing in OG CaTH: create it, then set its sign-in and verified dates and add its subscriptions and list types.
// Already there: never create it again, and apply only later dates and the missing subscriptions, list types and
// languages.
// Names, email and role are never compared or changed for a matched user (Decisions U11, U12), and nothing is ever
// deleted (U2). Pure: the same plan drives the dry run's prediction and the real run's calls.
export function planReverseUser(user: AiUser, index: OgCathIndex, reference: ReverseReferenceData): ReversePlan {
  const sourceId = user.userId;
  const subscriptionCount = user.subscriptions.length;
  const identity = mapAiUserIdentity(user);

  if (identity.kind === "skip") return { kind: "skip", reason: identity.reason, sourceId, subscriptionCount };
  if (identity.kind === "fail") return userFailure(sourceId, subscriptionCount, identity.reason, identity.detail);

  const matched = findSingleOgMatch(index, identity.userProvenance, identity.provenanceUserId);
  if (matched.kind === "fail") return userFailure(sourceId, subscriptionCount, matched.reason, matched.detail);
  const match = matched.match;

  const create = match ? undefined : toPiUserCreate(user, identity);
  if (create?.kind === "fail") return userFailure(sourceId, subscriptionCount, create.reason, create.detail);

  const { subscriptions, subscriptionFailures, alreadyInOgCath } = planSubscriptions(user, match, reference);
  const { listTypes, addedListTypes, removedListLanguages, listTypeFailures } = planListTypes(user, match, reference);
  const dates = toDatesToSend(user, match);

  const shared: PlannedRecords = {
    sourceId,
    subscriptionSkips: alreadyInOgCath > 0 ? { [REVERSE_SKIP_REASON.ALREADY_IN_OG_CATH]: alreadyInOgCath } : {},
    subscriptionFailures,
    listTypeFailures,
    subscriptionCount
  };
  if (match && !dates && !listTypes && subscriptions.length === 0) {
    return { kind: "unchanged", ...shared, ogUserId: match.userId as string };
  }

  return {
    kind: "write",
    ...shared,
    userProvenance: identity.userProvenance,
    provenanceUserId: identity.provenanceUserId,
    ...(create ? { create: create.user } : { ogUserId: match?.userId }),
    ...(dates ? { dates } : {}),
    subscriptions,
    ...(listTypes ? { listTypes, addedListTypes, removedListLanguages } : {})
  };
}

function findSingleOgMatch(index: OgCathIndex, userProvenance: string, provenanceUserId: string): OgMatch {
  const matches = findOgUsers(index, userProvenance, provenanceUserId);
  // PIP's lookup by identity is an Optional, so with two rows its PUT fails with a 500, and which row a subscription
  // belongs to is a guess (pi_user has no unique constraint on the identity)
  if (matches.length > 1) {
    return { kind: "fail", reason: REVERSE_FAILURE_REASON.OG_ACCOUNT_DUPLICATED, detail: `${matches.length} OG CaTH accounts` };
  }
  const match = matches[0];
  if (match && !match.userId) {
    return { kind: "fail", reason: REVERSE_FAILURE_REASON.WRITE_FAILED, detail: "OG CaTH account has no user ID" };
  }
  return { kind: "found", match };
}

function planSubscriptions(user: AiUser, match: OgIndexEntry | undefined, reference: ReverseReferenceData) {
  const knownKeys = match?.subscriptionKeys ?? new Set<string>();
  const subscriptions: MappedSubscription[] = [];
  const subscriptionFailures: NewFailure[] = [];
  let alreadyInOgCath = 0;
  for (const subscription of user.subscriptions) {
    const mapped = toPipSubscription(subscription, reference);
    if (mapped.kind === "fail") {
      subscriptionFailures.push({ recordType: RECORD_TYPE.SUBSCRIPTION, sourceId: mapped.sourceId, parentSourceId: user.userId, reason: mapped.reason });
    } else if (knownKeys.has(subscriptionKey(mapped.subscription))) {
      alreadyInOgCath++;
    } else {
      subscriptions.push(mapped.subscription);
    }
  }
  return { subscriptions, subscriptionFailures, alreadyInOgCath };
}

function planListTypes(user: AiUser, match: OgIndexEntry | undefined, reference: ReverseReferenceData) {
  const mappedListTypes = toPipListTypes(user.subscriptionListTypes[0], reference);
  const listTypeFailures: NewFailure[] = mappedListTypes.failures.map(({ value, reason }) => ({
    recordType: RECORD_TYPE.LIST_TYPE,
    sourceId: value,
    parentSourceId: user.userId,
    reason
  }));
  const existingListTypes = { listType: match?.listType ?? [], listLanguage: match?.listLanguage ?? [] };
  const listLanguage = mappedListTypes.listLanguage.length > 0 ? mappedListTypes.listLanguage : existingListTypes.listLanguage;
  const addedListTypes = {
    listType: without(mappedListTypes.listType, existingListTypes.listType),
    listLanguage: without(listLanguage, existingListTypes.listLanguage)
  };
  const removedListLanguages = without(existingListTypes.listLanguage, listLanguage);
  const listTypes = toListTypesToSend(existingListTypes, addedListTypes, listLanguage, removedListLanguages);
  return { listTypes, addedListTypes, removedListLanguages, listTypeFailures };
}

// A PI_AAD create is the only write that needs the running admin as requester
export function isMediaCreate(plan: ReversePlan): boolean {
  return plan.kind === "write" && plan.create?.userProvenance === MEDIA_PROVENANCE;
}

// The counts for a user with nothing to write: skipped, failed in CaTH, or already in OG CaTH and unchanged
export function countPlanned(plan: Exclude<ReversePlan, WritePlan>): PlanCounts {
  if (plan.kind === "skip") {
    return { ...countUser({ kind: "skipped", reason: plan.reason }, { skips: { [plan.reason]: plan.subscriptionCount } }), failures: [] };
  }
  if (plan.kind === "fail") {
    return { ...countUser({ kind: "failed" }, { skips: { [REVERSE_SKIP_REASON.USER_NOT_MIGRATED]: plan.subscriptionCount } }), failures: [plan.failure] };
  }
  return {
    ...countUser(
      { kind: "skipped", reason: REVERSE_SKIP_REASON.ALREADY_IN_OG_CATH },
      { failed: plan.subscriptionFailures.length, skips: plan.subscriptionSkips }
    ),
    failures: [...plan.subscriptionFailures, ...plan.listTypeFailures]
  };
}

// add/pi sets a new user's dates to now, so AI CaTH's are always set afterwards. A matched user's only move forward:
// PUT /account/provenance sets whatever it is sent. last_verified_date drives media re-verification and deletion in both
// systems, so a created media user must not get a fresh verification period.
function toDatesToSend(user: AiUser, match: OgIndexEntry | undefined): OgUserDates | undefined {
  const lastSignedInDate = toLaterDate(user.lastSignedInDate, match ? match.lastSignedInDate : undefined);
  const lastVerifiedDate = toLaterDate(user.lastVerifiedDate, match ? match.lastVerifiedDate : undefined);
  if (!lastSignedInDate && !lastVerifiedDate) return undefined;
  return { ...(lastSignedInDate && { lastSignedInDate }), ...(lastVerifiedDate && { lastVerifiedDate }) };
}

function toLaterDate(aiDate: Date | null, ogDate: Date | null | undefined): Date | undefined {
  if (!aiDate) return undefined;
  if (ogDate === undefined || ogDate === null) return aiDate;
  return aiDate.getTime() > ogDate.getTime() + DATE_TOLERANCE_MS ? aiDate : undefined;
}

// configure-list-types replaces the whole set. List types are only ever added (Decision U2), so a matched user is sent
// the union of OG CaTH's and AI CaTH's. The language is one choice (English, Welsh or both), so AI CaTH's replaces OG
// CaTH's (Decision U21). Nothing is sent when nothing differs.
function toListTypesToSend(existing: OgListTypes, added: OgListTypes, listLanguage: string[], removedListLanguages: string[]): OgListTypes | undefined {
  if (added.listType.length === 0 && added.listLanguage.length === 0 && removedListLanguages.length === 0) return undefined;
  return { listType: [...existing.listType, ...added.listType], listLanguage };
}

function userFailure(sourceId: string, subscriptionCount: number, reason: string, detail?: string): ReversePlan {
  return {
    kind: "fail",
    sourceId,
    subscriptionCount,
    failure: { recordType: RECORD_TYPE.USER, sourceId, reason, ...(detail ? { detail: detail.slice(0, MAX_COLUMN_LENGTH) } : {}) }
  };
}

function without(values: string[], existing: string[]): string[] {
  const known = new Set(existing);
  return values.filter((value) => !known.has(value));
}

interface PlannedRecords {
  // The AI CaTH user ID: the failure rows' source ID
  sourceId: string;
  // Subscriptions the read shows OG CaTH already has, so they are never sent
  subscriptionSkips: SkipCounts;
  subscriptionFailures: NewFailure[];
  listTypeFailures: NewFailure[];
  subscriptionCount: number;
}

export interface WritePlan extends PlannedRecords {
  kind: "write";
  userProvenance: string;
  provenanceUserId: string;
  // Exactly one of these: the add/pi body for a user missing from OG CaTH, or the matched OG CaTH user's ID
  create?: OgUserCreate;
  ogUserId?: string;
  // Set by PUT /account/provenance: AI CaTH's dates for a new user, or only the later ones for a matched user
  dates?: OgUserDates;
  // Only those OG CaTH lacks, one POST /subscription each
  subscriptions: MappedSubscription[];
  // The whole set for PUT configure-list-types, only when something is new
  listTypes?: OgListTypes;
  // The values in listTypes that OG CaTH does not have yet, and the languages AI CaTH's choice drops, for the run's users
  // Excel
  addedListTypes?: OgListTypes;
  removedListLanguages?: string[];
}

export type ReversePlan =
  | { kind: "skip"; reason: string; sourceId: string; subscriptionCount: number }
  | { kind: "fail"; sourceId: string; subscriptionCount: number; failure: NewFailure }
  | ({ kind: "unchanged"; ogUserId: string } & PlannedRecords)
  | WritePlan;

export interface PlanCounts extends UserCounts {
  failures: NewFailure[];
}

type OgMatch = { kind: "found"; match: OgIndexEntry | undefined } | { kind: "fail"; reason: string; detail: string };
