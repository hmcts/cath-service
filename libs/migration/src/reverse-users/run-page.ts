import type { MigrationLocale } from "../run/failure-csv.js";
import { RUN_MODE } from "../run/run-lifecycle.js";
import { countRunUsers, findRunUsers } from "../run/run-queries.js";
import { findAreaRun } from "../run/run-report.js";
import { REVERSE_USERS_AREA } from "./area.js";
import { checkDryRunGate } from "./dry-run-gate.js";
import { parseReverseUserMigrationOptions, type ReverseUserMigrationOptions } from "./options-validation.js";
import { buildReverseUserRunWorkbook } from "./run-workbook.js";
import { isOgCathTargetConfigured } from "./target-factory.js";

export async function countReverseRunUsers(runId: string): Promise<number> {
  return countRunUsers(runId);
}

// Runs from before users were recorded have none, so they have no workbook and are treated as not found
export async function buildReverseUserMigrationWorkbook(runId: string, t: MigrationLocale): Promise<Buffer | undefined> {
  const run = await findAreaRun(REVERSE_USERS_AREA, runId);
  if (!run) return undefined;
  const users = await findRunUsers(runId);
  if (users.length === 0) return undefined;
  return buildReverseUserRunWorkbook(users, { isDryRun: run.mode === RUN_MODE.DRY_RUN }, t);
}

// The options of a dry run that the gate would let start a migration now: the latest finished dry run with these
// options, within the hour, with no migration since (Decision U7). The confirm page checks the gate again
export async function findStartableReverseDryRunOptions(runId: string, now: Date): Promise<ReverseUserMigrationOptions | undefined> {
  if (!isOgCathTargetConfigured()) return undefined;
  const run = await findAreaRun(REVERSE_USERS_AREA, runId);
  if (!run || run.mode !== RUN_MODE.DRY_RUN) return undefined;
  const options = parseReverseUserMigrationOptions(run.options);
  if (!options) return undefined;
  const gate = await checkDryRunGate(options, now);
  return gate.kind === "ready" && gate.dryRun.runId === runId ? options : undefined;
}
