import { RUN_MODE, RUN_STATUS } from "../run/run-lifecycle.js";
import { findLatestRun, hasRunStartedSince, type MigrationRunRecord } from "../run/run-queries.js";
import { REVERSE_USER_MIGRATION_AREA } from "./area.js";
import type { ReverseUserMigrationOptions } from "./options-validation.js";

// The confirm page's "1 hour" copy is written out, not built from this; a test keeps the two in step
export const DRY_RUN_MAX_AGE_MS = 60 * 60 * 1000;

export const GATE_BLOCK_REASON = {
  NO_MATCHING_DRY_RUN: "NO_MATCHING_DRY_RUN",
  MIGRATION_SINCE: "MIGRATION_SINCE",
  DRY_RUN_TOO_OLD: "DRY_RUN_TOO_OLD"
} as const;

const FINISHED_STATUSES = [RUN_STATUS.COMPLETED, RUN_STATUS.COMPLETED_WITH_ERRORS];

// Plan Decision U7: a reverse migration starts only after a finished dry run with exactly these options, within the
// last hour, with no reverse migration since. Checked on the server for the confirm page's GET and POST.
export async function checkDryRunGate(options: ReverseUserMigrationOptions, now: Date): Promise<DryRunGate> {
  const dryRun = await findLatestRun(REVERSE_USER_MIGRATION_AREA, { modes: [RUN_MODE.DRY_RUN], status: FINISHED_STATUSES, options });
  if (!dryRun) return { kind: "blocked", reason: GATE_BLOCK_REASON.NO_MATCHING_DRY_RUN };

  // Only one run holds the lock, so a migration started after the dry run started also started after it finished
  if (await hasRunStartedSince(REVERSE_USER_MIGRATION_AREA, RUN_MODE.MIGRATE, dryRun.startedAt)) {
    return { kind: "blocked", reason: GATE_BLOCK_REASON.MIGRATION_SINCE };
  }

  const finishedAt = dryRun.finishedAt ?? dryRun.startedAt;
  if (finishedAt.getTime() < now.getTime() - DRY_RUN_MAX_AGE_MS) {
    return { kind: "blocked", reason: GATE_BLOCK_REASON.DRY_RUN_TOO_OLD };
  }

  return { kind: "ready", dryRun };
}

export type GateBlockReason = (typeof GATE_BLOCK_REASON)[keyof typeof GATE_BLOCK_REASON];

export type DryRunGate = { kind: "ready"; dryRun: MigrationRunRecord } | { kind: "blocked"; reason: GateBlockReason };
