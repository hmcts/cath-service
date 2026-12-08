import type { RunOutcome } from "../location-migration-service.js";

const STATUS_TEXT = { completed: "Completed", failed: "Failed", rejected: "Rejected" } as const;

// Counts and codes only: names and OG payload values never reach the audit log
export function describeRunForAudit(outcome: RunOutcome): string {
  const parts = [
    ...(outcome.kind === "rejected" ? [] : [`Run: ${outcome.runId}`]),
    `Status: ${STATUS_TEXT[outcome.kind]}`,
    ...(outcome.kind === "completed" ? [] : [`Reason: ${outcome.reason}`])
  ];
  const counts = outcome.kind === "rejected" ? null : outcome.counts;
  if (counts) {
    parts.push(
      `OG: ${counts.ogLocations}`,
      `AI: ${counts.aiLocations}`,
      `Added: ${counts.added}`,
      `Changed: ${counts.changed}`,
      `ID changed: ${counts.idChanged}`,
      `Removed: ${counts.removed}`,
      `Unchanged: ${counts.unchanged}`,
      `Not removed: ${counts.notRemoved}`
    );
  }
  return parts.join("; ");
}
