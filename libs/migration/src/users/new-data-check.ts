import type { SkipCounts } from "../run/run-queries.js";
import { addCounts, addSkipCounts, type BatchResult, countUser, emptyCounts } from "./batch-tally.js";
import { mapUser, SKIP_REASON } from "./mapping.js";
import type { SourceUser } from "./source.js";
import { findExistingUsers, findSubscriptionKeys } from "./target-queries.js";

const MIGRATED_CHANNEL = "EMAIL";

// CHECK mode (Decision 10): counts OG CaTH users and subscriptions not yet in AI CaTH, which also picks up earlier
// failures. Nothing is mapped or written. "migrated" holds the new count; third parties and non-email channels,
// which never arrive in AI CaTH, are counted as skipped.
export async function checkBatch(batch: SourceUser[]): Promise<BatchResult> {
  const users = batch.map((user) => ({ user, mapping: mapUser(user) }));
  const candidates = users.flatMap(({ user, mapping }) => (mapping.kind === "skip" ? [] : [user]));
  const existing = await findExistingUsers(
    candidates.map((user) => user.provenanceUserId),
    []
  );
  const subscriptionKeys = await findSubscriptionKeys([...existing.userIdByProvenanceId.values()]);
  let counts = emptyCounts();

  for (const { user, mapping } of users) {
    const subscriptions = user.subscriptions ?? [];
    if (mapping.kind === "skip") {
      counts = addCounts(counts, countUser({ kind: "skipped", reason: mapping.reason }, { skips: { [mapping.reason]: subscriptions.length } }));
      continue;
    }

    const existingUserId = existing.userIdByProvenanceId.get(user.provenanceUserId);
    const knownKeys = existingUserId ? (subscriptionKeys.get(existingUserId) ?? new Set<string>()) : new Set<string>();
    let migrated = 0;
    let skips: SkipCounts = {};

    for (const subscription of subscriptions) {
      if (subscription.channel !== MIGRATED_CHANNEL) {
        skips = addSkipCounts(skips, { [SKIP_REASON.NON_EMAIL_CHANNEL]: 1 });
      } else if (knownKeys.has(`${subscription.searchType}|${subscription.searchValue?.trim()}`)) {
        skips = addSkipCounts(skips, { [SKIP_REASON.ALREADY_IN_AI_CATH]: 1 });
      } else {
        migrated++;
      }
    }

    const userOutcome = existingUserId ? ({ kind: "skipped", reason: SKIP_REASON.ALREADY_IN_AI_CATH } as const) : ({ kind: "migrated" } as const);
    counts = addCounts(counts, countUser(userOutcome, { migrated, skips }));
  }

  return { ...counts, failures: [], processed: batch.length };
}
