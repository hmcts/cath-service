import { fetchOgLocationsCsv, type OgLocationsCsvFetchResult } from "@hmcts/pip-api-client";
import { prisma } from "@hmcts/postgres-prisma";
import { type ApplyResult, applyMigrationPlan } from "./apply/apply-migration.js";
import { buildComparisonWorkbook } from "./excel/comparison-workbook.js";
import { normaliseOgLocations } from "./og-locations/og-location-normaliser.js";
import { type OgLocation, parseOgLocations } from "./og-locations/og-location-parser.js";
import { loadAiLocations, loadDependents, loadTaxonomy } from "./plan/ai-location-queries.js";
import { buildMigrationPlan, type MigrationPlan } from "./plan/migration-plan.js";
import {
  completeRun,
  createRun,
  type FailureReason,
  failRun,
  getLatestRun,
  listRuns,
  markStaleRuns,
  RUN_STATUS,
  type RunActor,
  type RunCounts,
  type RunSummary,
  saveRunExcel
} from "./run/run-queries.js";

const TRANSACTION_OPTIONS = { timeout: 60_000, maxWait: 10_000, isolationLevel: "Serializable" } as const;
const FETCH_FAILURE_REASON: Record<Exclude<OgLocationsCsvFetchResult["kind"], "ok">, FailureReason> = {
  "not-configured": "not-configured",
  "token-failure": "token-failure",
  "http-status": "http-error",
  timeout: "timeout",
  "network-error": "unreachable",
  "invalid-body": "invalid-payload"
};

export async function runDryRun(actor: RunActor): Promise<RunOutcome> {
  await markStaleRuns();
  const created = await createRun({ isDryRun: true, actor });
  if (created.kind === "already-running") {
    return { kind: "rejected", reason: "already-running" };
  }
  const { runId } = created;

  try {
    const og = await fetchAndParseOgLocations(runId);
    if (og.kind === "failed") {
      await failRun(runId, og.reason);
      return { kind: "failed", runId, isDryRun: true, reason: og.reason, counts: null };
    }

    const taxonomy = await loadTaxonomy(prisma);
    const plan = buildMigrationPlan({
      og: normaliseOgLocations(og.locations, taxonomy),
      ai: await loadAiLocations(prisma),
      dependents: await loadDependents(prisma)
    });
    await completeRun(runId, plan, await buildComparisonWorkbook(plan, taxonomy));
    return { kind: "completed", runId, isDryRun: true, counts: toCounts(plan), blockingIssueCount: plan.blockingIssues.length };
  } catch (error) {
    logError(runId, "dry-run", error);
    await failRun(runId, "unexpected-error");
    return { kind: "failed", runId, isDryRun: true, reason: "unexpected-error", counts: null };
  }
}

export async function runMigration(actor: RunActor, dryRunId: string): Promise<RunOutcome> {
  await markStaleRuns();
  const dryRun = await getUsableDryRun(dryRunId);
  if (!dryRun?.planHash) {
    return { kind: "rejected", reason: "stale-dry-run" };
  }

  const created = await createRun({ isDryRun: false, actor, dryRunId });
  if (created.kind === "already-running") {
    return { kind: "rejected", reason: "already-running" };
  }
  const { runId } = created;
  const expectedPlanHash = dryRun.planHash;

  try {
    const og = await fetchAndParseOgLocations(runId);
    if (og.kind === "failed") {
      await failRun(runId, og.reason);
      return { kind: "failed", runId, isDryRun: false, reason: og.reason, counts: null };
    }

    // The run is completed inside the transaction, so its status commits or rolls back with the locations
    const applied = await prisma
      .$transaction(async (tx) => {
        const result = await applyMigrationPlan(tx, { ogLocations: og.locations, expectedPlanHash });
        if (result.kind === "applied") {
          await completeRun(runId, result.plan, null, tx);
        }
        return result;
      }, TRANSACTION_OPTIONS)
      .catch((error: unknown) => {
        logError(runId, "transaction", error);
        return null;
      });
    if (!applied) {
      await failRun(runId, "transaction-failed");
      return { kind: "failed", runId, isDryRun: false, reason: "transaction-failed", counts: null };
    }

    const counts = toCounts(applied.plan);
    if (applied.kind === "applied") {
      await attachExcel(runId, applied);
      return { kind: "completed", runId, isDryRun: false, counts, blockingIssueCount: 0 };
    }

    const excelFile = await buildExcel(runId, applied);
    const reason = applied.kind === "blocked" ? "blocked" : "plan-changed";
    await failRun(runId, reason, { plan: applied.plan, excelFile });
    return { kind: "failed", runId, isDryRun: false, reason, counts };
  } catch (error) {
    logError(runId, "migration", error);
    await failRun(runId, "unexpected-error");
    return { kind: "failed", runId, isDryRun: false, reason: "unexpected-error", counts: null };
  }
}

// Only the latest run can be confirmed, so the admin always starts from the comparison they last saw
export async function getUsableDryRun(dryRunId: string): Promise<RunSummary | null> {
  const latest = await getLatestRun();
  const isUsable =
    latest !== null &&
    latest.id === dryRunId &&
    latest.isDryRun &&
    latest.status === RUN_STATUS.completed &&
    latest.blockingIssueCount === 0 &&
    latest.planHash !== null;
  return isUsable ? latest : null;
}

export async function getLocationMigrationOverview(): Promise<LocationMigrationOverview> {
  const runs = await listRuns();
  return { aiLocationCount: await prisma.location.count(), runs, latestRun: runs[0] ?? null };
}

async function fetchAndParseOgLocations(runId: string): Promise<{ kind: "ok"; locations: OgLocation[] } | { kind: "failed"; reason: FailureReason }> {
  const fetched = await fetchOgLocationsCsv();
  if (fetched.kind !== "ok") {
    return { kind: "failed", reason: FETCH_FAILURE_REASON[fetched.kind] };
  }
  const parsed = parseOgLocations(fetched.body);
  if (parsed.kind === "invalid") {
    console.error(`Location migration: run=${runId} OG payload rejected: ${parsed.reason}`);
    return { kind: "failed", reason: "invalid-payload" };
  }
  return { kind: "ok", locations: parsed.locations };
}

function toCounts(plan: MigrationPlan): RunCounts {
  const { ogLocations, aiLocations, added, changed, idChanged, removed, unchanged, notRemoved } = plan.counts;
  return { ogLocations, aiLocations, added, changed, idChanged, removed, unchanged, notRemoved };
}

function logError(runId: string, stage: string, error: unknown): void {
  const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : "none";
  const name = error instanceof Error ? error.name : "unknown";
  console.error(`Location migration failed: run=${runId} stage=${stage} error=${name} code=${code}`);
}

// The migration has committed and its run is recorded as completed, so a missing comparison file is only logged
async function attachExcel(runId: string, applied: ApplyResult): Promise<void> {
  const excelFile = await buildExcel(runId, applied);
  if (!excelFile) {
    return;
  }
  try {
    await saveRunExcel(runId, excelFile);
  } catch (error) {
    logError(runId, "excel-save", error);
  }
}

async function buildExcel(runId: string, { plan, taxonomy }: ApplyResult): Promise<Buffer | null> {
  try {
    return await buildComparisonWorkbook(plan, taxonomy);
  } catch (error) {
    logError(runId, "excel", error);
    return null;
  }
}

export type RunOutcome =
  | { kind: "rejected"; reason: "already-running" | "stale-dry-run" }
  | { kind: "completed"; runId: string; isDryRun: boolean; counts: RunCounts; blockingIssueCount: number }
  | { kind: "failed"; runId: string; isDryRun: boolean; reason: FailureReason; counts: RunCounts | null };

export interface LocationMigrationOverview {
  aiLocationCount: number;
  runs: RunSummary[];
  latestRun: RunSummary | null;
}
