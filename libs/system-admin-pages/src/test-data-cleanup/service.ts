import { randomUUID } from "node:crypto";
import type { TestDataCleanupRequest, TestDataCleanupStatus } from "@hmcts/postgres-prisma";
import { PROVENANCE_LABELS } from "@hmcts/publication";
import {
  type BlobFailure,
  type CleanupCounts,
  type CleanupCriteria,
  type CleanupCriteriaInput,
  type CleanupFailure,
  type CriteriaValidationResult,
  countCleanupMatches,
  DATA_TYPES,
  type DataType,
  emptyCounts,
  isDataType,
  listSourceSystems,
  runCleanup,
  totalCount,
  validateCleanupCriteria
} from "@hmcts/test-data-cleanup";
import { AuditLogAction, type AuditLogData, logAction } from "../audit-log/logger.js";
import {
  findDecidedRequests,
  findPendingRequests,
  findRequestById,
  insertRequestWithAudit,
  recordCompletion,
  rejectWithAudit,
  startRunWithAudit
} from "./queries.js";

const HISTORY_LIMIT = 50;
const COMPLETION_SAVE_ATTEMPTS = 2;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CLEANUP_STATUS = {
  PENDING_APPROVAL: "PENDING_APPROVAL",
  REJECTED: "REJECTED",
  RUNNING: "RUNNING",
  COMPLETED: "COMPLETED",
  COMPLETED_WITH_ERRORS: "COMPLETED_WITH_ERRORS"
} as const satisfies Record<TestDataCleanupStatus, TestDataCleanupStatus>;

export async function getSourceSystemOptions(): Promise<SourceSystemOption[]> {
  const values = await listSourceSystems();
  return values.map((value) => ({ value, text: PROVENANCE_LABELS[value] ?? value }));
}

// Source systems are checked against the values actually stored, because provenance is free text with no enum
export async function validateCleanupRequestCriteria(input: CleanupCriteriaInput): Promise<CriteriaValidationResult> {
  return validateCleanupCriteria(input, await listSourceSystems());
}

export async function raiseRequest(criteria: CleanupCriteria, previewCounts: CleanupCounts, actor: CleanupActor): Promise<CleanupRequestView> {
  const id = randomUUID();
  const request = await insertRequestWithAudit(
    {
      id,
      prefix: criteria.prefix,
      dataTypes: criteria.dataTypes,
      createdFrom: toDbDate(criteria.createdFrom),
      createdTo: toDbDate(criteria.createdTo),
      sourceSystems: criteria.sourceSystems,
      previewCounts,
      requestedById: actor.id,
      requestedByEmail: actor.email
    },
    auditEntry(actor, AuditLogAction.TEST_DATA_CLEANUP_REQUEST, [
      `Request ID: ${id}`,
      describeCriteria(criteria),
      `Preview counts: ${describeCounts(previewCounts)}`
    ])
  );
  return toView(request);
}

export async function approveAndRun(id: string, actor: CleanupActor): Promise<ApproveResult> {
  const request = await getRequest(id);
  if (!request) return { kind: "not-found" };
  if (request.status !== CLEANUP_STATUS.PENDING_APPROVAL) return { kind: "not-pending", status: request.status };
  if (request.requestedById === actor.id) return { kind: "self-approval" };

  // More matches than the requester saw would delete records nobody has previewed, so a new request is needed
  const liveCounts = await countCleanupMatches(request.criteria);
  const increased = DATA_TYPES.filter((type) => liveCounts[type] > request.previewCounts[type]);
  if (increased.length > 0) return { kind: "counts-increased", increased };

  const isStarted = await startRunWithAudit(
    id,
    actor,
    auditEntry(actor, AuditLogAction.TEST_DATA_CLEANUP_APPROVE, [
      `Request ID: ${id}`,
      `Requested by: ${request.requestedByEmail}`,
      describeCriteria(request.criteria),
      `Preview counts: ${describeCounts(request.previewCounts)}`,
      `Counts at approval: ${describeCounts(liveCounts)}`
    ])
  );
  if (!isStarted) {
    const current = await getRequest(id);
    return { kind: "not-pending", status: current?.status ?? CLEANUP_STATUS.RUNNING };
  }

  const result = await runCleanup(request.criteria);
  const hasErrors = result.failures.length > 0 || result.blobFailures.length > 0 || result.skippedSteps.length > 0;

  // The deletion has already happened. The run is audited before the result is saved, so the audit log keeps what was
  // deleted even if saving fails, and a failed audit write never hides the outcome either.
  try {
    await logAction(
      auditEntry(actor, AuditLogAction.TEST_DATA_CLEANUP_RUN, [
        `Request ID: ${id}`,
        `Requested by: ${request.requestedByEmail}`,
        `Approved by: ${actor.email}`,
        describeCriteria(request.criteria),
        `Deleted: ${describeCounts(result.deleted)}`,
        `Blob files deleted: artefact=${result.blobFiles.artefact}, publications=${result.blobFiles.publications}`,
        `Failures: ${describeFailures(result.failures, result.blobFailures, result.skippedSteps)}`
      ])
    );
  } catch (error) {
    console.error(`Failed to audit test data clean-up run ${id}:`, error);
  }

  const completed = await saveCompletion(id, {
    status: hasErrors ? CLEANUP_STATUS.COMPLETED_WITH_ERRORS : CLEANUP_STATUS.COMPLETED,
    deletedCounts: { records: result.deleted, blobFiles: result.blobFiles },
    failures: {
      steps: result.failures.map(({ step, error }) => ({ step, error })),
      blobFailures: result.blobFailures.map(({ artefactId, error }) => ({ artefactId, error })),
      skippedSteps: result.skippedSteps
    }
  });
  if (!completed) {
    return { kind: "completion-not-recorded" };
  }

  return { kind: "approved", request: toView(completed) };
}

export async function rejectRequest(id: string, actor: CleanupActor): Promise<RejectResult> {
  const request = await getRequest(id);
  if (!request) return { kind: "not-found" };
  if (request.status !== CLEANUP_STATUS.PENDING_APPROVAL) return { kind: "not-pending", status: request.status };

  const isWithdrawal = request.requestedById === actor.id;
  const isRejected = await rejectWithAudit(
    id,
    actor,
    auditEntry(actor, AuditLogAction.TEST_DATA_CLEANUP_REJECT, [
      `Request ID: ${id}`,
      `Requested by: ${request.requestedByEmail}`,
      `${isWithdrawal ? "Withdrawn" : "Rejected"} by: ${actor.email}`,
      describeCriteria(request.criteria),
      `Preview counts: ${describeCounts(request.previewCounts)}`
    ])
  );
  if (!isRejected) {
    const current = await getRequest(id);
    return { kind: "not-pending", status: current?.status ?? CLEANUP_STATUS.REJECTED };
  }

  return { kind: "rejected", isWithdrawal };
}

export async function getRequest(id: string): Promise<CleanupRequestView | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const request = await findRequestById(id);
  return request ? toView(request) : null;
}

// Live counts sit next to the preview counts so the approver can see whether the data has changed
export async function getRequestWithLiveCounts(id: string): Promise<{ request: CleanupRequestView; liveCounts: CleanupCounts | null } | null> {
  const request = await getRequest(id);
  if (!request) return null;
  const liveCounts = request.status === CLEANUP_STATUS.PENDING_APPROVAL ? await countCleanupMatches(request.criteria) : null;
  return { request, liveCounts };
}

export async function listPending(): Promise<CleanupRequestView[]> {
  return (await findPendingRequests()).map(toView);
}

export async function listHistory(): Promise<CleanupRequestView[]> {
  return (await findDecidedRequests(HISTORY_LIMIT)).map(toView);
}

// One retry covers a transient database error. If both attempts fail the request stays RUNNING, and the run audit entry
// written beforehand is the record of what was deleted.
async function saveCompletion(id: string, data: Parameters<typeof recordCompletion>[1]): Promise<TestDataCleanupRequest | null> {
  for (let attempt = 1; attempt <= COMPLETION_SAVE_ATTEMPTS; attempt++) {
    try {
      return await recordCompletion(id, data);
    } catch (error) {
      console.error(`Failed to save the result of test data clean-up run ${id} (attempt ${attempt} of ${COMPLETION_SAVE_ATTEMPTS}):`, error);
    }
  }
  return null;
}

function toView(row: TestDataCleanupRequest): CleanupRequestView {
  const previewCounts = toCounts(row.previewCounts);
  const deleted = isRecord(row.deletedCounts) ? row.deletedCounts : null;
  const failures = isRecord(row.failures) ? row.failures : null;
  const deletedCounts = deleted ? toCounts(deleted.records) : null;

  return {
    id: row.id,
    criteria: {
      prefix: row.prefix,
      dataTypes: row.dataTypes.filter(isDataType),
      createdFrom: fromDbDate(row.createdFrom),
      createdTo: fromDbDate(row.createdTo),
      sourceSystems: row.sourceSystems
    },
    previewCounts,
    previewTotal: totalCount(previewCounts),
    deletedCounts,
    deletedTotal: deletedCounts ? totalCount(deletedCounts) : null,
    blobFiles:
      deleted && isRecord(deleted.blobFiles)
        ? { artefact: Number(deleted.blobFiles.artefact) || 0, publications: Number(deleted.blobFiles.publications) || 0 }
        : null,
    failures: (failures?.steps as CleanupFailure[] | undefined) ?? [],
    blobFailures: (failures?.blobFailures as BlobFailure[] | undefined) ?? [],
    skippedSteps: ((failures?.skippedSteps as string[] | undefined) ?? []).filter(isDataType),
    status: row.status,
    requestedById: row.requestedById,
    requestedByEmail: row.requestedByEmail,
    requestedAt: row.requestedAt,
    decidedByEmail: row.decidedByEmail,
    decidedAt: row.decidedAt,
    completedAt: row.completedAt
  };
}

function toCounts(value: unknown): CleanupCounts {
  const counts = emptyCounts();
  if (!isRecord(value)) return counts;
  for (const type of DATA_TYPES) {
    counts[type] = Number(value[type]) || 0;
  }
  return counts;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The date column holds a calendar date, stored as midnight UTC
function toDbDate(value: string | undefined): Date | undefined {
  return value ? new Date(`${value}T00:00:00.000Z`) : undefined;
}

function fromDbDate(value: Date | null): string | undefined {
  return value ? value.toISOString().slice(0, 10) : undefined;
}

function auditEntry(actor: CleanupActor, action: AuditLogAction, details: string[]): AuditLogData {
  return {
    userId: actor.id,
    userEmail: actor.email,
    userRole: actor.role ?? "SYSTEM_ADMIN",
    userProvenance: actor.provenance ?? "azure-ad",
    action,
    details: details.join("; ")
  };
}

function describeCriteria(criteria: CleanupCriteria): string {
  return [
    `Prefix: ${criteria.prefix}`,
    `Data types: ${criteria.dataTypes.join(", ")}`,
    `Created from: ${criteria.createdFrom ?? "any"}`,
    `Created to: ${criteria.createdTo ?? "any"}`,
    `Source systems: ${criteria.sourceSystems.length > 0 ? criteria.sourceSystems.join(", ") : "any"}`
  ].join("; ");
}

function describeCounts(counts: CleanupCounts): string {
  const perType = DATA_TYPES.map((type) => `${type}=${counts[type]}`).join(", ");
  return `${perType} (total ${totalCount(counts)})`;
}

function describeFailures(failures: CleanupFailure[], blobFailures: BlobFailure[], skippedSteps: DataType[]): string {
  const parts = [
    ...failures.map((failure) => `${failure.step}: ${failure.error}`),
    ...blobFailures.map((failure) => `files for artefact ${failure.artefactId}: ${failure.error}`),
    ...skippedSteps.map((step) => `${step}: skipped`)
  ];
  return parts.length > 0 ? parts.join(", ") : "none";
}

export interface CleanupActor {
  id: string;
  email: string;
  role?: string;
  provenance?: string;
}

export interface SourceSystemOption {
  value: string;
  text: string;
}

export interface CleanupRequestView {
  id: string;
  criteria: CleanupCriteria;
  previewCounts: CleanupCounts;
  previewTotal: number;
  deletedCounts: CleanupCounts | null;
  deletedTotal: number | null;
  blobFiles: { artefact: number; publications: number } | null;
  failures: CleanupFailure[];
  blobFailures: BlobFailure[];
  skippedSteps: DataType[];
  status: TestDataCleanupStatus;
  requestedById: string;
  requestedByEmail: string;
  requestedAt: Date;
  decidedByEmail: string | null;
  decidedAt: Date | null;
  completedAt: Date | null;
}

export type ApproveResult =
  | { kind: "approved"; request: CleanupRequestView }
  | { kind: "not-found" }
  | { kind: "self-approval" }
  | { kind: "not-pending"; status: TestDataCleanupStatus }
  | { kind: "counts-increased"; increased: DataType[] }
  | { kind: "completion-not-recorded" };

export type RejectResult = { kind: "rejected"; isWithdrawal: boolean } | { kind: "not-found" } | { kind: "not-pending"; status: TestDataCleanupStatus };
