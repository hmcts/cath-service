import { type Prisma, prisma } from "@hmcts/postgres-prisma";

export const MIGRATION_LOCK = "MIGRATION";

const FAILURE_SELECT = { recordType: true, sourceId: true, parentSourceId: true, reason: true, detail: true } satisfies Prisma.MigrationFailureSelect;
const NOTE_SELECT = { recordType: true, sourceId: true, kind: true, reason: true, detail: true } satisfies Prisma.MigrationRecordNoteSelect;
// note_id breaks ties, because a batch's notes share one created_at
const NOTE_ORDER = [{ createdAt: "asc" }, { noteId: "asc" }] satisfies Prisma.MigrationRecordNoteOrderByWithRelationInput[];
// failure_id breaks ties, because a batch's failures share one created_at
const FAILURE_ORDER = [{ createdAt: "asc" }, { failureId: "asc" }] satisfies Prisma.MigrationFailureOrderByWithRelationInput[];
const RUN_USER_SELECT = {
  ogUserId: true,
  aiUserId: true,
  userProvenance: true,
  role: true,
  outcome: true,
  reason: true,
  differingFields: true,
  subscriptionsAdded: true,
  subscriptionsInAi: true,
  subscriptionsSkipped: true,
  subscriptionsFailed: true,
  subscriptionsRemoved: true,
  listTypesAdded: true,
  listLanguagesAdded: true,
  listTypesRemoved: true,
  listLanguagesRemoved: true,
  listTypesFailed: true
} satisfies Prisma.MigrationRunUserSelect;

const RUN_SELECT = {
  runId: true,
  area: true,
  mode: true,
  options: true,
  status: true,
  failureReason: true,
  activeLock: true,
  heartbeatAt: true,
  startedByUserId: true,
  startedByEmail: true,
  startedByRole: true,
  startedByProvenance: true,
  startedAt: true,
  finishedAt: true,
  tallies: { select: { recordType: true, sourceTotal: true, migrated: true, skipped: true, failed: true } },
  skips: { select: { recordType: true, reason: true, count: true } }
} satisfies Prisma.MigrationRunSelect;

export async function createRun(run: NewRun): Promise<string> {
  const created = await prisma.migrationRun.create({
    data: {
      area: run.area,
      mode: run.mode,
      options: run.options as Prisma.InputJsonValue,
      status: "IN_PROGRESS",
      activeLock: MIGRATION_LOCK,
      ownerPod: process.env.HOSTNAME ?? null,
      heartbeatAt: new Date(),
      startedByUserId: run.actor.userId,
      startedByEmail: run.actor.email,
      startedByRole: run.actor.role,
      startedByProvenance: run.actor.provenance,
      tallies: { create: run.recordTypes.map((recordType) => ({ recordType })) }
    },
    select: { runId: true }
  });
  return created.runId;
}

// false means the run no longer holds the lock: stale-run recovery has already ended it
export async function recordHeartbeat(runId: string): Promise<boolean> {
  const result = await prisma.migrationRun.updateMany({ where: { runId, activeLock: { not: null } }, data: { heartbeatAt: new Date() } });
  return result.count === 1;
}

export async function setSourceTotals(runId: string, totals: Record<string, number>): Promise<void> {
  await prisma.$transaction(
    Object.entries(totals).map(([recordType, sourceTotal]) =>
      prisma.migrationRunTally.update({ where: { runId_recordType: { runId, recordType } }, data: { sourceTotal } })
    )
  );
}

// One transaction, so the skip reason counts always add up to the skipped tallies
export async function incrementTallies(runId: string, tallies: Record<string, TallyCounts>, skips: Record<string, SkipCounts>): Promise<void> {
  const skipCounts = Object.entries(skips).flatMap(([recordType, counts]) =>
    Object.entries(counts).flatMap(([reason, count]) => (count > 0 ? [{ recordType, reason, count }] : []))
  );
  await prisma.$transaction([
    ...Object.entries(tallies).map(([recordType, counts]) =>
      prisma.migrationRunTally.update({
        where: { runId_recordType: { runId, recordType } },
        data: { migrated: { increment: counts.migrated }, skipped: { increment: counts.skipped }, failed: { increment: counts.failed } }
      })
    ),
    ...skipCounts.map(({ recordType, reason, count }) =>
      prisma.migrationRunSkip.upsert({
        where: { runId_recordType_reason: { runId, recordType, reason } },
        create: { runId, recordType, reason, count },
        update: { count: { increment: count } }
      })
    )
  ]);
}

export async function recordFailures(runId: string, failures: NewFailure[]): Promise<void> {
  if (failures.length === 0) return;
  await prisma.migrationFailure.createMany({ data: failures.map((failure) => ({ ...failure, runId })) });
}

export async function recordNotes(runId: string, notes: NewNote[]): Promise<void> {
  if (notes.length === 0) return;
  await prisma.migrationRecordNote.createMany({ data: notes.map((note) => ({ ...note, runId })) });
}

// Conditional on the lock, so a run already marked interrupted by recoverStaleRuns is not overwritten
export async function recordRunUsers(runId: string, users: NewRunUser[]): Promise<void> {
  if (users.length === 0) return;
  await prisma.migrationRunUser.createMany({ data: users.map((user) => ({ ...user, runId })) });
}

export async function finishRun(runId: string, outcome: RunOutcome): Promise<boolean> {
  const result = await prisma.migrationRun.updateMany({
    where: { runId, activeLock: { not: null } },
    data: { status: outcome.status, failureReason: outcome.failureReason ?? null, activeLock: null, finishedAt: new Date() }
  });
  return result.count === 1;
}

export async function findStaleRuns(heartbeatBefore: Date): Promise<StaleRun[]> {
  return prisma.migrationRun.findMany({
    where: { activeLock: { not: null }, heartbeatAt: { lt: heartbeatBefore } },
    select: { runId: true }
  });
}

// Only the pod whose update changes the row (count 1) treats the run as recovered
export async function markRunInterrupted(runId: string, heartbeatBefore: Date): Promise<boolean> {
  const result = await prisma.migrationRun.updateMany({
    where: { runId, activeLock: { not: null }, heartbeatAt: { lt: heartbeatBefore } },
    data: { status: "FAILED", failureReason: "INTERRUPTED", activeLock: null, finishedAt: new Date() }
  });
  return result.count === 1;
}

export async function findActiveRun(): Promise<ActiveRun | null> {
  return prisma.migrationRun.findFirst({
    where: { activeLock: { not: null } },
    select: { runId: true, area: true, mode: true, startedByEmail: true, startedAt: true }
  });
}

export async function findRunById(runId: string): Promise<MigrationRunRecord | null> {
  return prisma.migrationRun.findUnique({ where: { runId }, select: RUN_SELECT });
}

export async function findRecentRuns(area: string, { modes, take }: { modes: string[]; take: number }): Promise<MigrationRunRecord[]> {
  return prisma.migrationRun.findMany({ where: { area, mode: { in: modes } }, orderBy: { startedAt: "desc" }, take, select: RUN_SELECT });
}

// options is an exact match (jsonb equality, so key order does not matter); scope matches only options.scope
export async function findLatestRun(
  area: string,
  filter: { modes: string[]; status?: string[]; scope?: string; options?: Prisma.InputJsonValue; hasSourceTotals?: boolean }
): Promise<MigrationRunRecord | null> {
  return prisma.migrationRun.findFirst({
    where: {
      area,
      mode: { in: filter.modes },
      ...(filter.status ? { status: { in: filter.status } } : {}),
      ...(filter.options !== undefined ? { options: { equals: filter.options } } : filter.scope ? { options: { path: ["scope"], equals: filter.scope } } : {}),
      ...(filter.hasSourceTotals ? { tallies: { some: { sourceTotal: { not: null } } } } : {})
    },
    orderBy: { startedAt: "desc" },
    select: RUN_SELECT
  });
}

export async function hasRunStartedSince(area: string, mode: string, since: Date): Promise<boolean> {
  const count = await prisma.migrationRun.count({ where: { area, mode, startedAt: { gt: since } } });
  return count > 0;
}

// Detail counts the failures with a detail, so a page knows whether to show the column for the whole reason
export async function countFailuresByReason(runId: string): Promise<FailureReasonCount[]> {
  const groups = await prisma.migrationFailure.groupBy({ by: ["reason"], where: { runId }, _count: { _all: true, detail: true } });
  return groups.map((group) => ({ reason: group.reason, total: group._count._all, withDetail: group._count.detail }));
}

export async function findFailuresPageByReason(runId: string, reason: string, page: number, pageSize: number): Promise<FailureRecord[]> {
  return prisma.migrationFailure.findMany({
    where: { runId, reason },
    orderBy: FAILURE_ORDER,
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: FAILURE_SELECT
  });
}

export async function findAllFailures(runId: string, reason?: string): Promise<FailureRecord[]> {
  return prisma.migrationFailure.findMany({ where: { runId, ...(reason ? { reason } : {}) }, orderBy: FAILURE_ORDER, select: FAILURE_SELECT });
}

export async function countNotesByReason(runId: string, kind: string): Promise<NoteReasonCount[]> {
  const groups = await prisma.migrationRecordNote.groupBy({ by: ["reason"], where: { runId, kind }, _count: { _all: true } });
  return groups.map((group) => ({ reason: group.reason, total: group._count._all }));
}

export async function findNotesPageByReason(runId: string, kind: string, reason: string, page: number, pageSize: number): Promise<NoteRecord[]> {
  return prisma.migrationRecordNote.findMany({
    where: { runId, kind, reason },
    orderBy: NOTE_ORDER,
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: NOTE_SELECT
  });
}

export async function findAllNotes(runId: string, kind: string, reason?: string): Promise<NoteRecord[]> {
  return prisma.migrationRecordNote.findMany({ where: { runId, kind, ...(reason ? { reason } : {}) }, orderBy: NOTE_ORDER, select: NOTE_SELECT });
}

export async function countRunUsers(runId: string): Promise<number> {
  return prisma.migrationRunUser.count({ where: { runId } });
}

export async function findRunUsers(runId: string, filter: { outcome?: string } = {}): Promise<RunUserRecord[]> {
  return prisma.migrationRunUser.findMany({
    where: { runId, ...(filter.outcome ? { outcome: filter.outcome } : {}) },
    select: RUN_USER_SELECT,
    orderBy: [{ createdAt: "asc" }, { ogUserId: "asc" }]
  });
}

export interface RunActor {
  userId: string;
  email: string;
  role: string;
  provenance: string;
}

export interface NewRun {
  area: string;
  mode: string;
  options: unknown;
  recordTypes: string[];
  actor: RunActor;
}

export interface TallyCounts {
  migrated: number;
  skipped: number;
  failed: number;
}

// Skipped records by reason code; the reasons belong to each area
export type SkipCounts = Record<string, number>;

export interface NewFailure {
  recordType: string;
  sourceId: string;
  parentSourceId?: string;
  reason: string;
  detail?: string;
}

export interface NewNote {
  recordType: string;
  sourceId: string;
  kind: string;
  reason: string;
  detail?: string;
}

export interface NoteReasonCount {
  reason: string;
  total: number;
}

export interface FailureReasonCount {
  reason: string;
  total: number;
  withDetail: number;
}

export interface RunOutcome {
  status: string;
  failureReason?: string;
}

export type MigrationRunRecord = Prisma.MigrationRunGetPayload<{ select: typeof RUN_SELECT }>;
export type NoteRecord = Prisma.MigrationRecordNoteGetPayload<{ select: typeof NOTE_SELECT }>;
export type FailureRecord = Prisma.MigrationFailureGetPayload<{ select: typeof FAILURE_SELECT }>;
export type RunUserRecord = Prisma.MigrationRunUserGetPayload<{ select: typeof RUN_USER_SELECT }>;
export type NewRunUser = RunUserRecord;

interface StaleRun {
  runId: string;
}

export interface ActiveRun {
  runId: string;
  area: string;
  mode: string;
  startedByEmail: string;
  startedAt: Date;
}
