import { AuditLogAction, type AuditLogData, logAction } from "@hmcts/system-admin-pages";
import type { MigrationRunRecord, TallyCounts } from "./run-queries.js";

const COMPLETION_ACTION_BY_AREA: Record<string, AuditLogAction> = {
  USERS: AuditLogAction.MIGRATE_USERS_RUN_FINISHED,
  REVERSE_USERS: AuditLogAction.MIGRATE_REVERSE_USERS_RUN_FINISHED
};
// Keyed on migration_run.trigger_type; a manual run's entry is already attributed to the admin, so it needs no label
const TRIGGER_LABELS: Record<string, string> = {
  SCHEDULED: "Scheduled"
};
const NO_ACTOR = { userId: null, userEmail: null, userRole: null, userProvenance: null };

export function describeRunStartForAudit(runId: string, mode: string, options: Record<string, unknown>): string {
  const optionParts = Object.entries(options)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${toLabel(key)}: ${String(value)}`);
  return [`Run ID: ${runId}`, `Mode: ${mode}`, ...optionParts].join("; ");
}

// A scheduled run is started outside any request, so the audit middleware cannot write its start entry
export async function logScheduledRunStarted(runId: string, mode: string, options: Record<string, unknown>): Promise<void> {
  await logWithoutFailing({
    ...NO_ACTOR,
    action: toStoredAction(AuditLogAction.MIGRATE_USERS_SCHEDULED_RUN_STARTED),
    details: [describeRunStartForAudit(runId, mode, options), `Trigger: ${TRIGGER_LABELS.SCHEDULED}`].join("; ")
  });
}

// The completion entry is written by the runner, outside any request, so it is attributed to the admin who started the
// run, or to no one for a scheduled run
export async function logRunFinished(
  run: RunForAudit,
  outcome: { status: string; failureReason?: string },
  tallies: Record<string, TallyCounts>
): Promise<void> {
  const action = COMPLETION_ACTION_BY_AREA[run.area] ?? `${run.area} migration run finished`;
  const counts = Object.entries(tallies).map(
    ([recordType, tally]) => `${toLabel(recordType)}: migrated ${tally.migrated}, skipped ${tally.skipped}, failed ${tally.failed}`
  );
  const reason = outcome.failureReason ? [`Reason: ${outcome.failureReason}`] : [];
  const triggerLabel = TRIGGER_LABELS[run.triggerType];
  const trigger = triggerLabel ? [`Trigger: ${triggerLabel}`] : [];

  await logWithoutFailing({
    userId: run.startedByUserId,
    userEmail: run.startedByEmail,
    userRole: run.startedByRole,
    userProvenance: run.startedByProvenance,
    action: toStoredAction(action),
    details: [`Run ID: ${run.runId}`, `Mode: ${run.mode}`, ...trigger, `Status: ${outcome.status}`, ...reason, ...counts].join("; ")
  });
}

async function logWithoutFailing(entry: AuditLogData): Promise<void> {
  try {
    await logAction(entry);
  } catch {
    // logAction has already logged the error; a missing audit entry must not stop the run
  }
}

// The same form the audit log middleware writes, so the viewer shows and filters both entries alike
function toStoredAction(action: string): string {
  return action.toUpperCase().replace(/[^A-Z0-9_]/g, "_");
}

function toLabel(key: string): string {
  const words = key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export type RunForAudit = Pick<
  MigrationRunRecord,
  "runId" | "area" | "mode" | "triggerType" | "startedByUserId" | "startedByEmail" | "startedByRole" | "startedByProvenance"
>;
