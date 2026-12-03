import { type Prisma, prisma } from "@hmcts/postgres-prisma";
import type { MigrationPlan, NotRemovedLocation, Usage } from "../plan/migration-plan.js";

const STALE_AFTER_MS = 15 * 60 * 1000;
const UNIQUE_CONSTRAINT_CODE = "P2002";
const HISTORY_LIMIT = 20;
const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Every column except excel_file, which is only read for a download
const SUMMARY_SELECT = {
  id: true,
  isDryRun: true,
  status: true,
  startedAt: true,
  completedAt: true,
  startedByUserId: true,
  startedByEmail: true,
  dryRunId: true,
  failureReason: true,
  ogLocationCount: true,
  aiLocationCount: true,
  addedCount: true,
  changedCount: true,
  idChangedCount: true,
  removedCount: true,
  unchangedCount: true,
  notRemovedCount: true,
  blockingIssueCount: true,
  dependentCounts: true,
  notRemoved: true,
  planHash: true
} as const;

export const RUN_STATUS = { inProgress: "IN_PROGRESS", completed: "COMPLETED", failed: "FAILED" } as const;

export function isRunId(value: unknown): value is string {
  return typeof value === "string" && RUN_ID.test(value);
}

export async function markStaleRuns(now = new Date()): Promise<number> {
  const result = await prisma.locationMigrationRun.updateMany({
    where: { status: RUN_STATUS.inProgress, startedAt: { lt: new Date(now.getTime() - STALE_AFTER_MS) } },
    data: { status: RUN_STATUS.failed, failureReason: "interrupted", completedAt: now }
  });
  return result.count;
}

export async function createRun({ isDryRun, actor, dryRunId }: CreateRunInput): Promise<CreateRunResult> {
  try {
    const run = await prisma.locationMigrationRun.create({
      data: { isDryRun, status: RUN_STATUS.inProgress, startedByUserId: actor.userId, startedByEmail: actor.email, dryRunId: dryRunId ?? null },
      select: { id: true }
    });
    return { kind: "created", runId: run.id };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return { kind: "already-running" };
    }
    throw error;
  }
}

export async function completeRun(runId: string, plan: MigrationPlan, excelFile: Buffer | null, client: Prisma.TransactionClient = prisma): Promise<void> {
  await client.locationMigrationRun.update({
    where: { id: runId },
    data: { status: RUN_STATUS.completed, completedAt: new Date(), ...toPlanFields(plan), excelFile: toBytes(excelFile) }
  });
}

export async function saveRunExcel(runId: string, excelFile: Buffer): Promise<void> {
  await prisma.locationMigrationRun.update({ where: { id: runId }, data: { excelFile: toBytes(excelFile) } });
}

export async function failRun(runId: string, failureReason: FailureReason, outcome?: { plan: MigrationPlan; excelFile: Buffer | null }): Promise<void> {
  await prisma.locationMigrationRun.update({
    where: { id: runId },
    data: {
      status: RUN_STATUS.failed,
      completedAt: new Date(),
      failureReason,
      ...(outcome ? { ...toPlanFields(outcome.plan), excelFile: toBytes(outcome.excelFile) } : {})
    }
  });
}

export async function listRuns(limit = HISTORY_LIMIT): Promise<RunSummary[]> {
  const runs = await prisma.locationMigrationRun.findMany({ select: SUMMARY_SELECT, orderBy: { startedAt: "desc" }, take: limit });
  const withExcel = await runIdsWithExcel(runs.map((run) => run.id));
  return runs.map((run) => toRunSummary(run, withExcel.has(run.id)));
}

export async function getLatestRun(): Promise<RunSummary | null> {
  const run = await prisma.locationMigrationRun.findFirst({ select: SUMMARY_SELECT, orderBy: { startedAt: "desc" } });
  if (!run) return null;
  const withExcel = await runIdsWithExcel([run.id]);
  return toRunSummary(run, withExcel.has(run.id));
}

export async function getRunExcel(runId: string): Promise<RunExcel | null> {
  const run = await prisma.locationMigrationRun.findUnique({ where: { id: runId }, select: { excelFile: true, startedAt: true, isDryRun: true } });
  return run?.excelFile ? { excelFile: Buffer.from(run.excelFile), startedAt: run.startedAt, isDryRun: run.isDryRun } : null;
}

async function runIdsWithExcel(runIds: string[]): Promise<Set<string>> {
  if (runIds.length === 0) return new Set();
  const rows = await prisma.locationMigrationRun.findMany({ where: { id: { in: runIds }, excelFile: { not: null } }, select: { id: true } });
  return new Set(rows.map((row) => row.id));
}

function toPlanFields(plan: MigrationPlan) {
  return {
    ogLocationCount: plan.counts.ogLocations,
    aiLocationCount: plan.counts.aiLocations,
    addedCount: plan.counts.added,
    changedCount: plan.counts.changed,
    idChangedCount: plan.counts.idChanged,
    removedCount: plan.counts.removed,
    unchangedCount: plan.counts.unchanged,
    notRemovedCount: plan.counts.notRemoved,
    blockingIssueCount: plan.blockingIssues.length,
    dependentCounts: { ...plan.movedRecords },
    notRemoved: plan.notRemoved.map((location) => ({ ...location })),
    planHash: plan.planHash
  };
}

function toBytes(file: Buffer | null): Uint8Array<ArrayBuffer> | null {
  return file ? new Uint8Array(file) : null;
}

function toRunSummary(run: RunRow, hasExcel: boolean): RunSummary {
  return {
    id: run.id,
    isDryRun: run.isDryRun,
    status: run.status as RunStatus,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    startedByEmail: run.startedByEmail,
    dryRunId: run.dryRunId,
    failureReason: (run.failureReason as FailureReason | null) ?? null,
    counts:
      run.addedCount === null
        ? null
        : {
            ogLocations: run.ogLocationCount ?? 0,
            aiLocations: run.aiLocationCount ?? 0,
            added: run.addedCount,
            changed: run.changedCount ?? 0,
            idChanged: run.idChangedCount ?? 0,
            removed: run.removedCount ?? 0,
            unchanged: run.unchangedCount ?? 0,
            notRemoved: run.notRemovedCount ?? 0
          },
    blockingIssueCount: run.blockingIssueCount ?? 0,
    movedRecords: toUsage(run.dependentCounts),
    notRemoved: toNotRemoved(run.notRemoved),
    planHash: run.planHash,
    hasExcel
  };
}

function toUsage(value: unknown): Usage | null {
  if (!isRecord(value)) return null;
  const count = (key: string) => (typeof value[key] === "number" ? (value[key] as number) : 0);
  return {
    artefacts: count("artefacts"),
    archivedArtefacts: count("archivedArtefacts"),
    subscriptions: count("subscriptions"),
    locationMetadata: count("locationMetadata")
  };
}

function toNotRemoved(value: unknown): NotRemovedLocation[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((location) => ({
    locationId: Number(location.locationId),
    name: typeof location.name === "string" ? location.name : "",
    artefacts: Number(location.artefacts ?? 0),
    archivedArtefacts: Number(location.archivedArtefacts ?? 0),
    subscriptions: Number(location.subscriptions ?? 0)
  }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === UNIQUE_CONSTRAINT_CODE;
}

export type RunStatus = (typeof RUN_STATUS)[keyof typeof RUN_STATUS];

export type FailureReason =
  | "not-configured"
  | "token-failure"
  | "unreachable"
  | "timeout"
  | "http-error"
  | "invalid-payload"
  | "blocked"
  | "plan-changed"
  | "transaction-failed"
  | "interrupted"
  | "stale-dry-run"
  | "unexpected-error";

export interface RunActor {
  userId: string;
  email: string;
  // Stored on the shared migration lock, which the audit log entry for a recovered run is attributed to
  role?: string;
  provenance?: string;
}

interface CreateRunInput {
  isDryRun: boolean;
  actor: RunActor;
  dryRunId?: string;
}

export type CreateRunResult = { kind: "created"; runId: string } | { kind: "already-running" };

export interface RunCounts {
  ogLocations: number;
  aiLocations: number;
  added: number;
  changed: number;
  idChanged: number;
  removed: number;
  unchanged: number;
  notRemoved: number;
}

export interface RunSummary {
  id: string;
  isDryRun: boolean;
  status: RunStatus;
  startedAt: Date;
  completedAt: Date | null;
  startedByEmail: string;
  dryRunId: string | null;
  failureReason: FailureReason | null;
  counts: RunCounts | null;
  blockingIssueCount: number;
  movedRecords: Usage | null;
  notRemoved: NotRemovedLocation[];
  planHash: string | null;
  hasExcel: boolean;
}

export interface RunExcel {
  excelFile: Buffer;
  startedAt: Date;
  isDryRun: boolean;
}

type RunRow = Prisma.LocationMigrationRunGetPayload<{ select: typeof SUMMARY_SELECT }>;
