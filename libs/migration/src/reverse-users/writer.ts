import { addSkipCounts, countUser, RECORD_TYPE } from "../run/batch-tally.js";
import { STOP_REASON } from "../run/run-lifecycle.js";
import { RunStoppedError } from "../run/run-stopped-error.js";
import { REVERSE_FAILURE_REASON, REVERSE_SKIP_REASON } from "./mapping.js";
import type { OgCathTarget } from "./og-cath-target.js";
import { isMediaCreate, type PlanCounts, type WritePlan } from "./planning.js";
import type { MediaCreateRequester } from "./requester.js";

// At most 10 OG CaTH requests a second, sequentially (plan Decision U6)
export const MIN_REQUEST_INTERVAL_MS = 100;

const MAX_COLUMN_LENGTH = 255;
const ACCOUNT_GONE_DETAIL = "OG CaTH account not found";

// Spaces calls at least MIN_REQUEST_INTERVAL_MS apart, from the start of one to the start of the next
export function createPacer(now: () => number = Date.now, sleep: (ms: number) => Promise<void> = delay): () => Promise<void> {
  let lastCallAt: number | undefined;
  return async () => {
    if (lastCallAt !== undefined) {
      const waitMs = lastCallAt + MIN_REQUEST_INTERVAL_MS - now();
      if (waitMs > 0) await sleep(waitMs);
    }
    lastCallAt = now();
  };
}

// One user's writes, in order: create it if it is missing, set its sign-in date, add each missing subscription, then
// its list types. A dry run makes no call and counts the plan, which already holds PIP's predictable rules.
// Throws PipUnavailableError when the run cannot go on, and RunStoppedError when a PI_AAD create has no OG CaTH admin
// to request it.
export async function writeUser(plan: WritePlan, context: WriteContext): Promise<WrittenCounts> {
  const requesterId = isMediaCreate(plan) ? requireOgAdmin(context.requester) : undefined;
  if (context.isDryRun) return migratedCounts(plan, plan.subscriptions.length, plan.ogUserId);

  const account = plan.create ? await createOgUser(plan.create, requesterId, context) : { kind: "created" as const, userId: plan.ogUserId as string };
  if (account.kind === "rejected") return rejectedCounts(plan, account.errorMessages);

  const written = await writeUpdates(plan, account.userId, context);
  return written.isAccountGone
    ? accountGoneCounts(plan, written.subscriptionsCreated, account.userId)
    : migratedCounts(plan, written.subscriptionsCreated, account.userId);
}

async function createOgUser(create: NonNullable<WritePlan["create"]>, requesterId: string | undefined, { target, pace }: WriteContext) {
  await pace();
  const created = await target.createUser(create, requesterId);
  if (created.kind === "requester-not-found") throw new RunStoppedError(STOP_REASON.REQUESTER_NOT_OG_ADMIN);
  return created;
}

// Each write waits for the one before it so the pacer holds OG CaTH to its request rate
async function writeUpdates(plan: WritePlan, ogUserId: string, { target, pace }: WriteContext): Promise<UpdateOutcome> {
  if (plan.dates) {
    await pace();
    const updated = await target.updateDates(plan.userProvenance, plan.provenanceUserId, plan.dates);
    if (updated.kind === "not-found") return { subscriptionsCreated: 0, isAccountGone: true };
  }

  let subscriptionsCreated = 0;
  for (const subscription of plan.subscriptions) {
    await pace();
    const written = await target.createSubscription({ ...subscription, userId: ogUserId });
    if (written.kind === "not-found") return { subscriptionsCreated, isAccountGone: true };
    subscriptionsCreated++;
  }

  if (plan.listTypes) {
    await pace();
    const configured = await target.configureListTypes(ogUserId, plan.listTypes);
    if (configured.kind === "not-found") return { subscriptionsCreated, isAccountGone: true };
  }

  return { subscriptionsCreated, isAccountGone: false };
}

// The check up front covers every PI_AAD create the run planned; this one catches a media user added to AI CaTH after it
function requireOgAdmin(requester: MediaCreateRequester): string {
  if (requester.kind !== "og-admin") throw new RunStoppedError(STOP_REASON.REQUESTER_NOT_OG_ADMIN);
  return requester.ogUserId;
}

function migratedCounts(plan: WritePlan, subscriptionsCreated: number, ogUserId: string | undefined): WrittenCounts {
  return {
    ...countUser({ kind: "migrated" }, { migrated: subscriptionsCreated, failed: plan.subscriptionFailures.length, skips: plan.subscriptionSkips }),
    failures: [...plan.subscriptionFailures, ...plan.listTypeFailures],
    ...(ogUserId ? { ogUserId } : {})
  };
}

// ERRORED_ACCOUNTS: PIP's messages are fixed text, never the user's email or names
function rejectedCounts(plan: WritePlan, errorMessages: string[]): WrittenCounts {
  const detail = (errorMessages.join("; ") || "rejected").slice(0, MAX_COLUMN_LENGTH);
  return {
    ...countUser({ kind: "failed" }, { skips: { [REVERSE_SKIP_REASON.USER_NOT_MIGRATED]: plan.subscriptionCount } }),
    failures: [{ recordType: RECORD_TYPE.USER, sourceId: plan.sourceId, reason: REVERSE_FAILURE_REASON.REJECTED_BY_OG_CATH, detail }]
  };
}

// The OG CaTH user went between the read and a write. What was written stays; the rest is not sent, and the next run's
// read decides again.
function accountGoneCounts(plan: WritePlan, subscriptionsCreated: number, ogUserId: string): WrittenCounts {
  return {
    ogUserId,
    ...countUser(
      { kind: "failed" },
      {
        migrated: subscriptionsCreated,
        failed: plan.subscriptionFailures.length,
        skips: addSkipCounts(plan.subscriptionSkips, { [REVERSE_SKIP_REASON.USER_NOT_MIGRATED]: plan.subscriptions.length - subscriptionsCreated })
      }
    ),
    failures: [
      { recordType: RECORD_TYPE.USER, sourceId: plan.sourceId, reason: REVERSE_FAILURE_REASON.WRITE_FAILED, detail: ACCOUNT_GONE_DETAIL },
      ...plan.subscriptionFailures,
      ...plan.listTypeFailures
    ]
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// The OG CaTH user the writes went to: the matched user, or the one just created. A dry run's create has none yet
export interface WrittenCounts extends PlanCounts {
  ogUserId?: string;
}

export interface WriteContext {
  target: OgCathTarget;
  isDryRun: boolean;
  requester: MediaCreateRequester;
  pace: () => Promise<void>;
}

interface UpdateOutcome {
  subscriptionsCreated: number;
  isAccountGone: boolean;
}
