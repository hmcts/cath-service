import type { SourceUser } from "./source.js";

export function countSource(users: SourceUser[]): SourceCounts {
  return { users: users.length, subscriptions: users.reduce((total, user) => total + (user.subscriptions?.length ?? 0), 0) };
}

// The contract has no search, so an individual user is found in the full fetch: by email, ignoring case, or by user ID
export function findSourceUser(users: SourceUser[], query: string): SourceUserMatch {
  const needle = query.trim().toLowerCase();
  const matches = needle.includes("@")
    ? users.filter((user) => user.email?.trim().toLowerCase() === needle)
    : users.filter((user) => user.userId?.toLowerCase() === needle);

  if (matches.length === 0) return { kind: "not-found" };
  if (matches.length > 1) return { kind: "ambiguous" };
  return { kind: "found", user: matches[0] };
}

export interface SourceCounts {
  users: number;
  subscriptions: number;
}

export type SourceUserMatch = { kind: "found"; user: SourceUser } | { kind: "not-found" } | { kind: "ambiguous" };
