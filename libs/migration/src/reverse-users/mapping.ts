import type { AiUser } from "./ai-cath-source.js";
import { OG_CATH_LIST_TYPES } from "./og-cath-list-types.js";
import type { OgSubscriptionCreate, OgUserCreate } from "./og-cath-target.js";
import type { ReverseReferenceData } from "./reference-data.js";

// The agreed mapping tables back to PIP's formats (plan.md section 2). A refinement is a one-line edit here.

export const REVERSE_FAILURE_REASON = {
  UNMAPPED_PROVENANCE: "UNMAPPED_PROVENANCE",
  USER_INVALID: "USER_INVALID",
  OG_ACCOUNT_DUPLICATED: "OG_ACCOUNT_DUPLICATED",
  LOCATION_NOT_FOUND: "LOCATION_NOT_FOUND",
  UNMAPPED_SEARCH_TYPE: "UNMAPPED_SEARCH_TYPE",
  LIST_TYPE_NOT_FOUND: "LIST_TYPE_NOT_FOUND",
  LIST_TYPE_NOT_IN_OG_CATH: "LIST_TYPE_NOT_IN_OG_CATH",
  UNMAPPED_LANGUAGE: "UNMAPPED_LANGUAGE",
  REJECTED_BY_OG_CATH: "REJECTED_BY_OG_CATH",
  WRITE_FAILED: "WRITE_FAILED"
} as const;

// Every skipped user and subscription is counted under exactly one of these, in this display order
export const REVERSE_SKIP_REASON = {
  ADMIN_ACCOUNT: "ADMIN_ACCOUNT",
  ALREADY_IN_OG_CATH: "ALREADY_IN_OG_CATH",
  NO_LONGER_IN_AI_CATH: "NO_LONGER_IN_AI_CATH",
  USER_NOT_MIGRATED: "USER_NOT_MIGRATED"
} as const;

export const MIGRATED_ROLE = "VERIFIED";
// A VERIFIED PI_AAD create needs an OG CaTH admin as x-requester-id (AccountAuthorisationService userCanCreateAccount)
export const MEDIA_PROVENANCE = "PI_AAD";

// OG CaTH creates admins itself at sign-in, so every admin is skipped, SSO admins included (plan Decision U13)
const ADMIN_ROLES = new Set(["SYSTEM_ADMIN", "INTERNAL_ADMIN_CTSC", "INTERNAL_ADMIN_LOCAL"]);

// Every provenance ID is a valid OG CaTH sign-in identity, Crime IDAM included (Decision U10). PIP refuses a VERIFIED
// SSO user (validation/validator/ProvenanceValidator.java checkRoles), so SSO is not mapped.
const PROVENANCE_MAP: Record<string, string> = {
  PI_AAD: "PI_AAD",
  CFT_IDAM: "CFT_IDAM",
  CRIME_IDAM: "CRIME_IDAM"
};

// PIP's check constraint allows only these and LIST_TYPE (db/migration/V1.23__remove_caseId_and_urn_subscriptions.sql).
// Any other value is not a PIP SearchType, which POST /subscription answers with a 400.
const SEARCH_TYPE_MAP: Record<string, string> = {
  LOCATION_ID: "LOCATION_ID",
  CASE_NUMBER: "CASE_NUMBER",
  CASE_NAME: "CASE_NAME"
};

const LANGUAGE_MAP: Record<string, string> = {
  ENGLISH: "ENGLISH",
  WELSH: "WELSH"
};

// PIP's limit (validation/validator/ConditionalEmailValidator.java), not AI CaTH's 255. PIP also checks the email is
// well formed (Apache Commons EmailValidator), which CaTH does not copy: such a user is rejected by OG CaTH.
const MAX_EMAIL_LENGTH = 254;
const MAX_COLUMN_LENGTH = 255;
const LOCATION_ID = /^\d{1,9}$/;

// Who the user is in OG CaTH: matched on (provenance, provenance ID), as PIP's findExistingByProvenanceId does
export function mapAiUserIdentity(user: AiUser): IdentityMapping {
  if (ADMIN_ROLES.has(user.role)) {
    return { kind: "skip", reason: REVERSE_SKIP_REASON.ADMIN_ACCOUNT };
  }
  if (user.role !== MIGRATED_ROLE) {
    return { kind: "fail", reason: REVERSE_FAILURE_REASON.USER_INVALID, detail: `role ${user.role}` };
  }

  const userProvenance = PROVENANCE_MAP[user.userProvenance];
  if (!userProvenance) {
    return { kind: "fail", reason: REVERSE_FAILURE_REASON.UNMAPPED_PROVENANCE, detail: `provenance ${user.userProvenance}` };
  }
  if (!user.userProvenanceId.trim()) {
    return { kind: "fail", reason: REVERSE_FAILURE_REASON.USER_INVALID, detail: "missing provenance user ID" };
  }

  return { kind: "map", userProvenance, provenanceUserId: user.userProvenanceId };
}

// The body of POST /account/add/pi for a user missing from OG CaTH. PIP generates the user ID and sets every date to
// now, so neither is sent; the sign-in date is set afterwards. Its email is checked as PIP's ConditionalEmailValidator
// does, so the dry run predicts the rejection. A matched user's email is never sent or checked (Decision U12).
export function toPiUserCreate(user: AiUser, identity: { userProvenance: string; provenanceUserId: string }): PiUserMapping {
  const email = user.email.trim();
  if (!email) return { kind: "fail", reason: REVERSE_FAILURE_REASON.USER_INVALID, detail: "missing email" };
  if (email.length > MAX_EMAIL_LENGTH) return { kind: "fail", reason: REVERSE_FAILURE_REASON.USER_INVALID, detail: "email too long" };

  return {
    kind: "map",
    user: {
      userProvenance: identity.userProvenance,
      provenanceUserId: identity.provenanceUserId,
      email,
      roles: MIGRATED_ROLE,
      ...(user.firstName?.trim() ? { forenames: user.firstName.trim() } : {}),
      ...(user.surname?.trim() ? { surname: user.surname.trim() } : {})
    }
  };
}

// A subscription as POST /subscription takes it, less the OG CaTH user ID, which the writer adds once it is known
export function toPipSubscription(subscription: AiUser["subscriptions"][number], reference: ReverseReferenceData): SubscriptionMapping {
  const sourceId = `${subscription.searchType}:${subscription.searchValue}`.slice(0, MAX_COLUMN_LENGTH);
  const searchType = SEARCH_TYPE_MAP[subscription.searchType];
  if (!searchType) return { kind: "fail", reason: REVERSE_FAILURE_REASON.UNMAPPED_SEARCH_TYPE, sourceId };

  const searchValue = subscription.searchValue.trim();
  // Location IDs are the same in both systems (#1483 Decision 12)
  if (searchType === "LOCATION_ID") {
    const locationName = LOCATION_ID.test(searchValue) ? reference.locationNameById.get(Number(searchValue)) : undefined;
    if (locationName === undefined) return { kind: "fail", reason: REVERSE_FAILURE_REASON.LOCATION_NOT_FOUND, sourceId };
    return { kind: "map", subscription: { channel: "EMAIL", searchType, searchValue: String(Number(searchValue)), locationName } };
  }

  const caseNumber = subscription.caseNumber?.trim() || (searchType === "CASE_NUMBER" ? searchValue : undefined);
  const caseName = subscription.caseName?.trim() || (searchType === "CASE_NAME" ? searchValue : undefined);
  return {
    kind: "map",
    subscription: { channel: "EMAIL", searchType, searchValue, ...(caseNumber ? { caseNumber } : {}), ...(caseName ? { caseName } : {}) }
  };
}

// List types go by name, looked up from this environment's list_types table, never a hard-coded ID, then renamed where
// OG CaTH calls the same list something else. A name OG CaTH does not have, or an unknown language, fails on its own
// (the failure names the AI CaTH list type); the rest are still sent.
export function toPipListTypes(preferences: AiUser["subscriptionListTypes"][number] | undefined, reference: ReverseReferenceData): ListTypeMapping {
  const failures: ListTypeMapping["failures"] = [];
  const listType = new Set<string>();
  const listLanguage = new Set<string>();

  for (const id of preferences?.listTypeIds ?? []) {
    const name = reference.listTypeNameById.get(id);
    if (name === undefined) {
      failures.push({ value: String(id), reason: REVERSE_FAILURE_REASON.LIST_TYPE_NOT_FOUND });
      continue;
    }
    if (OG_CATH_LIST_TYPES.has(name)) listType.add(name);
    else failures.push({ value: name, reason: REVERSE_FAILURE_REASON.LIST_TYPE_NOT_IN_OG_CATH });
  }

  for (const language of preferences?.listLanguage ?? []) {
    const mapped = LANGUAGE_MAP[language];
    if (mapped === undefined) failures.push({ value: language.slice(0, MAX_COLUMN_LENGTH), reason: REVERSE_FAILURE_REASON.UNMAPPED_LANGUAGE });
    else listLanguage.add(mapped);
  }

  return { listType: [...listType], listLanguage: [...listLanguage], failures };
}

// The key PIP replaces a subscription on (service/subscription/SubscriptionService.java duplicateSubscriptionHandler), so
// a subscription the read shows is never sent, and the replacement never happens
export function subscriptionKey(subscription: { searchType: string; searchValue: string }): string {
  return `${subscription.searchType}|${subscription.searchValue}`;
}

export type ReverseSkipReason = (typeof REVERSE_SKIP_REASON)[keyof typeof REVERSE_SKIP_REASON];

export type IdentityMapping =
  | { kind: "skip"; reason: ReverseSkipReason }
  | { kind: "fail"; reason: string; detail: string }
  | { kind: "map"; userProvenance: string; provenanceUserId: string };

export type PiUserMapping = { kind: "fail"; reason: string; detail: string } | { kind: "map"; user: OgUserCreate };

export type MappedSubscription = Omit<OgSubscriptionCreate, "userId">;

export type SubscriptionMapping = { kind: "fail"; reason: string; sourceId: string } | { kind: "map"; subscription: MappedSubscription };

export interface ListTypeMapping {
  listType: string[];
  listLanguage: string[];
  failures: { value: string; reason: string }[];
}
