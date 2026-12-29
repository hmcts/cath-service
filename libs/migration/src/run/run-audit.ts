import { AuditLogAction, logAction } from "@hmcts/system-admin-pages";
import type { MigrationRunRecord, TallyCounts } from "./run-queries.js";

const COMPLETION_ACTION_BY_AREA: Record<string, AuditLogAction> = {
  USERS: AuditLogAction.MIGRATE_USERS_RUN_FINISHED,
  PUBLICATIONS: AuditLogAction.MIGRATE_PUBLICATIONS_RUN_FINISHED,
  REVERSE_USERS: AuditLogAction.MIGRATE_REVERSE_USERS_RUN_FINISHED
};

export function describeRunStartForAudit(runId: string, mode: string, options: Record<string, unknown>): string {
  const optionParts = Object.entries(options)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${toLabel(key)}: ${String(value)}`);
  return [`Run ID: ${runId}`, `Mode: ${mode}`, ...optionParts].join("; ");
}

// The completion entry is written by the runner, outside any request, so it is attributed to the admin who started the run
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

  try {
    await logAction({
      userId: run.startedByUserId,
      userEmail: run.startedByEmail,
      userRole: run.startedByRole,
      userProvenance: run.startedByProvenance,
      // The same form the audit log middleware writes, so the viewer shows and filters both entries alike
      action: action.toUpperCase().replace(/[^A-Z0-9_]/g, "_"),
      details: [`Run ID: ${run.runId}`, `Mode: ${run.mode}`, `Status: ${outcome.status}`, ...reason, ...counts].join("; ")
    });
  } catch {
    // logAction has already logged the error; a missing audit entry must not stop the run from finishing
  }
}

function toLabel(key: string): string {
  const words = key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export type RunForAudit = Pick<MigrationRunRecord, "runId" | "area" | "mode" | "startedByUserId" | "startedByEmail" | "startedByRole" | "startedByProvenance">;
