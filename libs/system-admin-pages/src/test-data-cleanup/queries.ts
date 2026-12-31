import { type Prisma, prisma, type TestDataCleanupRequest, type TestDataCleanupStatus } from "@hmcts/postgres-prisma";
import type { AuditLogData } from "../audit-log/logger.js";

const PENDING_APPROVAL: TestDataCleanupStatus = "PENDING_APPROVAL";

// The request and its audit entry are written together, so a request never exists unaudited
export async function insertRequestWithAudit(data: Prisma.TestDataCleanupRequestCreateInput, audit: AuditLogData): Promise<TestDataCleanupRequest> {
  const [request] = await prisma.$transaction([prisma.testDataCleanupRequest.create({ data }), prisma.auditLog.create({ data: audit })]);
  return request;
}

// The status filter makes the transition atomic: of two concurrent approvals only one matches, and the requester never matches
export async function startRunWithAudit(id: string, decider: Decider, audit: AuditLogData): Promise<boolean> {
  return await prisma.$transaction(async (tx) => {
    const result = await tx.testDataCleanupRequest.updateMany({
      where: { id, status: PENDING_APPROVAL, requestedById: { not: decider.id } },
      data: { status: "RUNNING", decidedById: decider.id, decidedByEmail: decider.email, decidedAt: new Date() }
    });
    if (result.count !== 1) return false;
    await tx.auditLog.create({ data: audit });
    return true;
  });
}

// The requester may reject their own request, which is how they withdraw it
export async function rejectWithAudit(id: string, decider: Decider, audit: AuditLogData): Promise<boolean> {
  return await prisma.$transaction(async (tx) => {
    const result = await tx.testDataCleanupRequest.updateMany({
      where: { id, status: PENDING_APPROVAL },
      data: { status: "REJECTED", decidedById: decider.id, decidedByEmail: decider.email, decidedAt: new Date() }
    });
    if (result.count !== 1) return false;
    await tx.auditLog.create({ data: audit });
    return true;
  });
}

export async function recordCompletion(id: string, data: CompletionData): Promise<TestDataCleanupRequest> {
  return await prisma.testDataCleanupRequest.update({
    where: { id },
    data: { status: data.status, deletedCounts: data.deletedCounts, failures: data.failures, completedAt: new Date() }
  });
}

export async function findRequestById(id: string): Promise<TestDataCleanupRequest | null> {
  return await prisma.testDataCleanupRequest.findUnique({ where: { id } });
}

export async function findPendingRequests(): Promise<TestDataCleanupRequest[]> {
  return await prisma.testDataCleanupRequest.findMany({ where: { status: PENDING_APPROVAL }, orderBy: { requestedAt: "desc" } });
}

export async function findDecidedRequests(limit: number): Promise<TestDataCleanupRequest[]> {
  return await prisma.testDataCleanupRequest.findMany({ where: { status: { not: PENDING_APPROVAL } }, orderBy: { requestedAt: "desc" }, take: limit });
}

interface Decider {
  id: string;
  email: string;
}

interface CompletionData {
  status: TestDataCleanupStatus;
  deletedCounts: Prisma.InputJsonValue;
  failures: Prisma.InputJsonValue;
}
