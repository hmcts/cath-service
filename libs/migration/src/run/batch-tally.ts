import type { NewFailure, RunUserRecord, SkipCounts, TallyCounts } from "./run-queries.js";

// Both areas tally users and subscriptions; the other record types only label failure rows
export const RECORD_TYPE = {
  USER: "USER",
  SUBSCRIPTION: "SUBSCRIPTION",
  LIST_TYPE: "LIST_TYPE"
} as const;

export const USER_RECORD_TYPES = [RECORD_TYPE.USER, RECORD_TYPE.SUBSCRIPTION];

export function emptyTallies(): UserTallies {
  return { USER: { migrated: 0, skipped: 0, failed: 0 }, SUBSCRIPTION: { migrated: 0, skipped: 0, failed: 0 } };
}

export function emptyCounts(): UserCounts {
  return { tallies: emptyTallies(), skips: { USER: {}, SUBSCRIPTION: {} } };
}

// The skipped tallies are summed from the skip reasons, so every skipped record has exactly one reason
export function countUser(user: UserOutcome, subscriptions: SubscriptionOutcome): UserCounts {
  const subscriptionSkips = addSkipCounts({}, subscriptions.skips ?? {});
  const userSkips: SkipCounts = user.kind === "skipped" ? { [user.reason]: 1 } : {};
  return {
    tallies: {
      USER: { migrated: user.kind === "migrated" ? 1 : 0, skipped: user.kind === "skipped" ? 1 : 0, failed: user.kind === "failed" ? 1 : 0 },
      SUBSCRIPTION: { migrated: subscriptions.migrated ?? 0, skipped: sumSkipCounts(subscriptionSkips), failed: subscriptions.failed ?? 0 }
    },
    skips: { USER: userSkips, SUBSCRIPTION: subscriptionSkips }
  };
}

export function addTallies(total: UserTallies, batch: UserTallies): UserTallies {
  const sum = (recordType: keyof UserTallies) => ({
    migrated: total[recordType].migrated + batch[recordType].migrated,
    skipped: total[recordType].skipped + batch[recordType].skipped,
    failed: total[recordType].failed + batch[recordType].failed
  });
  return { USER: sum("USER"), SUBSCRIPTION: sum("SUBSCRIPTION") };
}

export function addCounts(total: UserCounts, batch: UserCounts): UserCounts {
  return { tallies: addTallies(total.tallies, batch.tallies), skips: addSkips(total.skips, batch.skips) };
}

// Reasons with a zero count are left out, so no empty row is stored or shown
export function addSkipCounts(total: SkipCounts, added: SkipCounts): SkipCounts {
  const reasons = [...new Set([...Object.keys(total), ...Object.keys(added)])];
  return Object.fromEntries(reasons.map((reason): [string, number] => [reason, (total[reason] ?? 0) + (added[reason] ?? 0)]).filter(([, count]) => count > 0));
}

export function sumSkipCounts(skips: SkipCounts): number {
  return Object.values(skips).reduce((sum, count) => sum + count, 0);
}

function addSkips(total: UserSkips, batch: UserSkips): UserSkips {
  return { USER: addSkipCounts(total.USER, batch.USER), SUBSCRIPTION: addSkipCounts(total.SUBSCRIPTION, batch.SUBSCRIPTION) };
}

export type UserTallies = Record<(typeof USER_RECORD_TYPES)[number], TallyCounts>;

export type UserSkips = Record<(typeof USER_RECORD_TYPES)[number], SkipCounts>;

export interface UserCounts {
  tallies: UserTallies;
  skips: UserSkips;
}

export type UserOutcome = { kind: "migrated" } | { kind: "failed" } | { kind: "skipped"; reason: string };

export interface SubscriptionOutcome {
  migrated?: number;
  failed?: number;
  skips?: SkipCounts;
}

export interface BatchResult extends UserCounts {
  failures: NewFailure[];
  users?: RunUserRecord[];
  processed: number;
}
