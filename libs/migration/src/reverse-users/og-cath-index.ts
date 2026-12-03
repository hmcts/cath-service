import { subscriptionKey } from "./mapping.js";
import type { OgUser } from "./og-cath-target.js";

// One OG CaTH read per run, held in memory and keyed by (provenance, provenance ID) only: an exact, case-sensitive
// match, as PIP's findExistingByProvenanceId (database/UserRepository.java:22-24). Email is not a key in either system.
// Every OG row is kept, because pi_user has no unique constraint on the identity and PIP's own lookup by it
// (findByProvenanceUserIdAndUserProvenance, an Optional) fails when there are two.
// It is not updated after a write: AI CaTH's user_provenance_id is unique and each user is read once per run, so no
// identity is written twice in a run, and the next run reads OG CaTH afresh.
export function buildOgCathIndex(users: OgUser[]): OgCathIndex {
  const index: OgCathIndex = new Map();
  for (const user of users) {
    if (!user.userProvenance || !user.provenanceUserId) continue;
    const key = indexKey(user.userProvenance, user.provenanceUserId);
    index.set(key, [...(index.get(key) ?? []), toEntry(user)]);
  }
  return index;
}

// Every OG CaTH row for the identity: none, one, or more than one
export function findOgUsers(index: OgCathIndex, userProvenance: string, provenanceUserId: string): OgIndexEntry[] {
  return index.get(indexKey(userProvenance, provenanceUserId)) ?? [];
}

function indexKey(userProvenance: string, provenanceUserId: string): string {
  return `${userProvenance}|${provenanceUserId}`;
}

function toEntry(user: OgUser): OgIndexEntry {
  return {
    userId: user.userId,
    roles: user.roles,
    lastSignedInDate: toDate(user.lastSignedInDate),
    lastVerifiedDate: toDate(user.lastVerifiedDate),
    subscriptionKeys: new Set((user.subscriptions ?? []).map(subscriptionKey)),
    listType: [...(user.subscriptionListType?.listType ?? [])],
    listLanguage: [...(user.subscriptionListType?.listLanguage ?? [])]
  };
}

function toDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface OgIndexEntry {
  userId?: string;
  roles?: string;
  lastSignedInDate: Date | null;
  lastVerifiedDate: Date | null;
  subscriptionKeys: Set<string>;
  listType: string[];
  listLanguage: string[];
}

export type OgCathIndex = Map<string, OgIndexEntry[]>;
