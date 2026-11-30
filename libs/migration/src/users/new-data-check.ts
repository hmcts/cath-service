import { type BatchResult, emptyTallies } from "./batch-tally.js";
import { mapUser } from "./mapping.js";
import type { SourceUser } from "./source.js";
import { findExistingUsers, findSubscriptionKeys } from "./target-queries.js";

const MIGRATED_CHANNEL = "EMAIL";

// CHECK mode (Decision 10): counts OG CaTH users and subscriptions not yet in AI CaTH, which also picks up earlier
// failures. Nothing is mapped or written. "migrated" holds the new count; third parties and non-email channels,
// which never arrive in AI CaTH, are counted as skipped.
export async function checkBatch(batch: SourceUser[]): Promise<BatchResult> {
  const candidates = batch.filter((user) => mapUser(user).kind !== "skip");
  const existing = await findExistingUsers(
    candidates.map((user) => user.provenanceUserId),
    []
  );
  const subscriptionKeys = await findSubscriptionKeys([...existing.userIdByProvenanceId.values()]);
  const tallies = emptyTallies();

  for (const user of batch) {
    const subscriptions = user.subscriptions ?? [];
    if (!candidates.includes(user)) {
      tallies.USER.skipped++;
      tallies.SUBSCRIPTION.skipped += subscriptions.length;
      continue;
    }

    const existingUserId = existing.userIdByProvenanceId.get(user.provenanceUserId);
    const knownKeys = existingUserId ? (subscriptionKeys.get(existingUserId) ?? new Set<string>()) : new Set<string>();
    tallies.USER[existingUserId ? "skipped" : "migrated"]++;

    for (const subscription of subscriptions) {
      const isNew = subscription.channel === MIGRATED_CHANNEL && !knownKeys.has(`${subscription.searchType}|${subscription.searchValue?.trim()}`);
      tallies.SUBSCRIPTION[isNew ? "migrated" : "skipped"]++;
    }
  }

  return { tallies, failures: [], processed: batch.length };
}
