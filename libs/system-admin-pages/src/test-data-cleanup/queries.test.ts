import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  findDecidedRequests,
  findPendingRequests,
  findRequestById,
  insertRequestWithAudit,
  recordCompletion,
  rejectWithAudit,
  startRunWithAudit
} from "./queries.js";

const tx = {
  testDataCleanupRequest: { updateMany: vi.fn() },
  auditLog: { create: vi.fn() }
};

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    testDataCleanupRequest: {
      create: vi.fn(),
      update: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn()
    },
    auditLog: { create: vi.fn() }
  }
}));

const AUDIT = { userId: "u", userEmail: "u@example.com", userRole: "SYSTEM_ADMIN", userProvenance: "SSO", action: "a", details: "d" };
const DECIDER = { id: "approver-id", email: "approver@example.com" };

describe("test data clean-up queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation(async (arg: unknown) =>
      typeof arg === "function" ? (arg as (client: typeof tx) => unknown)(tx) : Promise.all(arg as Promise<unknown>[])
    );
  });

  it("should insert the request and its audit entry in one transaction", async () => {
    // Arrange
    vi.mocked(prisma.testDataCleanupRequest.create).mockResolvedValue({ id: "r-1" } as any);
    vi.mocked(prisma.auditLog.create).mockResolvedValue({} as any);
    const data = { id: "r-1", prefix: "E2E_123_", previewCounts: {}, requestedById: "u", requestedByEmail: "u@example.com" };

    // Act
    const result = await insertRequestWithAudit(data, AUDIT);

    // Assert
    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(prisma.testDataCleanupRequest.create).toHaveBeenCalledWith({ data });
    expect(prisma.auditLog.create).toHaveBeenCalledWith({ data: AUDIT });
    expect(result).toEqual({ id: "r-1" });
  });

  describe("startRunWithAudit", () => {
    it("should move only a pending request not raised by the approver to running, and audit it", async () => {
      // Arrange
      tx.testDataCleanupRequest.updateMany.mockResolvedValue({ count: 1 });

      // Act
      const result = await startRunWithAudit("r-1", DECIDER, AUDIT);

      // Assert
      expect(result).toBe(true);
      expect(tx.testDataCleanupRequest.updateMany).toHaveBeenCalledWith({
        where: { id: "r-1", status: "PENDING_APPROVAL", requestedById: { not: DECIDER.id } },
        data: { status: "RUNNING", decidedById: DECIDER.id, decidedByEmail: DECIDER.email, decidedAt: expect.any(Date) }
      });
      expect(tx.auditLog.create).toHaveBeenCalledWith({ data: AUDIT });
    });

    it("should not audit when no row moved", async () => {
      // Arrange
      tx.testDataCleanupRequest.updateMany.mockResolvedValue({ count: 0 });

      // Act
      const result = await startRunWithAudit("r-1", DECIDER, AUDIT);

      // Assert
      expect(result).toBe(false);
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    });
  });

  describe("rejectWithAudit", () => {
    it("should move a pending request to rejected whoever raised it, and audit it", async () => {
      // Arrange
      tx.testDataCleanupRequest.updateMany.mockResolvedValue({ count: 1 });

      // Act
      const result = await rejectWithAudit("r-1", DECIDER, AUDIT);

      // Assert
      expect(result).toBe(true);
      expect(tx.testDataCleanupRequest.updateMany).toHaveBeenCalledWith({
        where: { id: "r-1", status: "PENDING_APPROVAL" },
        data: { status: "REJECTED", decidedById: DECIDER.id, decidedByEmail: DECIDER.email, decidedAt: expect.any(Date) }
      });
      expect(tx.auditLog.create).toHaveBeenCalledOnce();
    });

    it("should not audit when the request was no longer pending", async () => {
      // Arrange
      tx.testDataCleanupRequest.updateMany.mockResolvedValue({ count: 0 });

      // Act & Assert
      await expect(rejectWithAudit("r-1", DECIDER, AUDIT)).resolves.toBe(false);
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    });
  });

  it("should record the completion status, counts and failures", async () => {
    // Arrange
    vi.mocked(prisma.testDataCleanupRequest.update).mockResolvedValue({ id: "r-1" } as any);

    // Act
    await recordCompletion("r-1", { status: "COMPLETED", deletedCounts: { records: {} }, failures: { steps: [] } });

    // Assert
    expect(prisma.testDataCleanupRequest.update).toHaveBeenCalledWith({
      where: { id: "r-1" },
      data: { status: "COMPLETED", deletedCounts: { records: {} }, failures: { steps: [] }, completedAt: expect.any(Date) }
    });
  });

  it("should find a request by id", async () => {
    // Arrange
    vi.mocked(prisma.testDataCleanupRequest.findUnique).mockResolvedValue(null);

    // Act
    await findRequestById("r-1");

    // Assert
    expect(prisma.testDataCleanupRequest.findUnique).toHaveBeenCalledWith({ where: { id: "r-1" } });
  });

  it("should list pending requests newest first", async () => {
    // Arrange
    vi.mocked(prisma.testDataCleanupRequest.findMany).mockResolvedValue([]);

    // Act
    await findPendingRequests();

    // Assert
    expect(prisma.testDataCleanupRequest.findMany).toHaveBeenCalledWith({ where: { status: "PENDING_APPROVAL" }, orderBy: { requestedAt: "desc" } });
  });

  it("should list decided requests newest first up to the limit", async () => {
    // Arrange
    vi.mocked(prisma.testDataCleanupRequest.findMany).mockResolvedValue([]);

    // Act
    await findDecidedRequests(50);

    // Assert
    expect(prisma.testDataCleanupRequest.findMany).toHaveBeenCalledWith({
      where: { status: { not: "PENDING_APPROVAL" } },
      orderBy: { requestedAt: "desc" },
      take: 50
    });
  });
});
