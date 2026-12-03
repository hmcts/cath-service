import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MigrationPlan } from "../plan/migration-plan.js";
import { completeRun, createRun, failRun, getLatestRun, getRunExcel, isRunId, listRuns, markStaleRuns, saveRunExcel } from "./run-queries.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    locationMigrationRun: {
      updateMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn()
    }
  }
}));

const ACTOR = { userId: "user-1", email: "admin@example.com" };
const RUN_ID = "0b0f3a7e-6a3c-4d43-9b1e-2f6f1a1c2d3e";
const PLAN = {
  counts: { added: 1, changed: 2, idChanged: 3, removed: 4, unchanged: 5, notRemoved: 1, skippedTest: 0, ogLocations: 11, aiLocations: 13 },
  blockingIssues: [{ code: "og-empty" }],
  movedRecords: { artefacts: 7, archivedArtefacts: 1, subscriptions: 2, locationMetadata: 0 },
  notRemoved: [{ locationId: 9, name: "In Use", artefacts: 1, archivedArtefacts: 0, subscriptions: 0 }],
  planHash: "a".repeat(64)
} as unknown as MigrationPlan;
const PLAN_FIELDS = {
  ogLocationCount: 11,
  aiLocationCount: 13,
  addedCount: 1,
  changedCount: 2,
  idChangedCount: 3,
  removedCount: 4,
  unchangedCount: 5,
  notRemovedCount: 1,
  blockingIssueCount: 1,
  dependentCounts: { artefacts: 7, archivedArtefacts: 1, subscriptions: 2, locationMetadata: 0 },
  notRemoved: [{ locationId: 9, name: "In Use", artefacts: 1, archivedArtefacts: 0, subscriptions: 0 }],
  planHash: "a".repeat(64)
};

function runRow(overrides: Record<string, unknown> = {}) {
  return {
    id: RUN_ID,
    isDryRun: true,
    status: "COMPLETED",
    startedAt: new Date("2026-12-03T10:00:00Z"),
    completedAt: new Date("2026-12-03T10:00:05Z"),
    startedByUserId: "user-1",
    startedByEmail: "admin@example.com",
    dryRunId: null,
    failureReason: null,
    ...PLAN_FIELDS,
    ...overrides
  };
}

describe("run-queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("isRunId", () => {
    it("should accept a UUID and reject anything else", () => {
      // Act & Assert
      expect(isRunId(RUN_ID)).toBe(true);
      expect(isRunId(RUN_ID.toUpperCase())).toBe(true);
      expect(isRunId("not-a-uuid")).toBe(false);
      expect(isRunId(`${RUN_ID}x`)).toBe(false);
      expect(isRunId(["a"])).toBe(false);
      expect(isRunId(undefined)).toBe(false);
    });
  });

  describe("markStaleRuns", () => {
    it("should mark runs in progress for more than 15 minutes as failed and interrupted", async () => {
      // Arrange
      const now = new Date("2026-12-03T12:00:00Z");
      vi.mocked(prisma.locationMigrationRun.updateMany).mockResolvedValue({ count: 1 });

      // Act
      const result = await markStaleRuns(now);

      // Assert
      expect(result).toBe(1);
      expect(prisma.locationMigrationRun.updateMany).toHaveBeenCalledWith({
        where: { status: "IN_PROGRESS", startedAt: { lt: new Date("2026-12-03T11:45:00Z") } },
        data: { status: "FAILED", failureReason: "interrupted", completedAt: now }
      });
    });
  });

  describe("createRun", () => {
    it("should create an in-progress run for the actor", async () => {
      // Arrange
      vi.mocked(prisma.locationMigrationRun.create).mockResolvedValue({ id: RUN_ID } as never);

      // Act
      const result = await createRun({ isDryRun: false, actor: ACTOR, dryRunId: "dry-1" });

      // Assert
      expect(result).toEqual({ kind: "created", runId: RUN_ID });
      expect(prisma.locationMigrationRun.create).toHaveBeenCalledWith({
        data: { isDryRun: false, status: "IN_PROGRESS", startedByUserId: "user-1", startedByEmail: "admin@example.com", dryRunId: "dry-1" },
        select: { id: true }
      });
    });

    it("should report already-running when the single in-progress index rejects the row", async () => {
      // Arrange
      vi.mocked(prisma.locationMigrationRun.create).mockRejectedValue(Object.assign(new Error("Unique constraint"), { code: "P2002" }));

      // Act
      const result = await createRun({ isDryRun: true, actor: ACTOR });

      // Assert
      expect(result).toEqual({ kind: "already-running" });
    });

    it("should rethrow any other error", async () => {
      // Arrange
      vi.mocked(prisma.locationMigrationRun.create).mockRejectedValue(new Error("connection lost"));

      // Act & Assert
      await expect(createRun({ isDryRun: true, actor: ACTOR })).rejects.toThrow("connection lost");
    });
  });

  describe("completeRun", () => {
    it("should store the counts, hash, not removed locations and Excel file", async () => {
      // Act
      await completeRun(RUN_ID, PLAN, Buffer.from("xlsx"));

      // Assert
      expect(prisma.locationMigrationRun.update).toHaveBeenCalledWith({
        where: { id: RUN_ID },
        data: { status: "COMPLETED", completedAt: expect.any(Date), ...PLAN_FIELDS, excelFile: new Uint8Array(Buffer.from("xlsx")) }
      });
    });

    it("should complete a run without a file when none could be built", async () => {
      // Act
      await completeRun(RUN_ID, PLAN, null);

      // Assert
      expect(prisma.locationMigrationRun.update).toHaveBeenCalledWith({ where: { id: RUN_ID }, data: expect.objectContaining({ excelFile: null }) });
    });

    it("should complete the run through the given transaction client", async () => {
      // Arrange
      const tx = { locationMigrationRun: { update: vi.fn() } };

      // Act
      await completeRun(RUN_ID, PLAN, null, tx as never);

      // Assert
      expect(tx.locationMigrationRun.update).toHaveBeenCalledWith({ where: { id: RUN_ID }, data: expect.objectContaining({ status: "COMPLETED" }) });
      expect(prisma.locationMigrationRun.update).not.toHaveBeenCalled();
    });
  });

  describe("saveRunExcel", () => {
    it("should store only the Excel file", async () => {
      // Act
      await saveRunExcel(RUN_ID, Buffer.from("xlsx"));

      // Assert
      expect(prisma.locationMigrationRun.update).toHaveBeenCalledWith({
        where: { id: RUN_ID },
        data: { excelFile: new Uint8Array(Buffer.from("xlsx")) }
      });
    });
  });

  describe("failRun", () => {
    it("should store only the reason when there is no plan", async () => {
      // Act
      await failRun(RUN_ID, "timeout");

      // Assert
      expect(prisma.locationMigrationRun.update).toHaveBeenCalledWith({
        where: { id: RUN_ID },
        data: { status: "FAILED", completedAt: expect.any(Date), failureReason: "timeout" }
      });
    });

    it("should also store the plan and Excel file when there is one", async () => {
      // Act
      await failRun(RUN_ID, "plan-changed", { plan: PLAN, excelFile: Buffer.from("xlsx") });

      // Assert
      expect(prisma.locationMigrationRun.update).toHaveBeenCalledWith({
        where: { id: RUN_ID },
        data: expect.objectContaining({ status: "FAILED", failureReason: "plan-changed", addedCount: 1, excelFile: expect.any(Uint8Array) })
      });
    });
  });

  describe("listRuns", () => {
    it("should list the latest 20 runs without selecting the Excel file", async () => {
      // Arrange
      vi.mocked(prisma.locationMigrationRun.findMany)
        .mockResolvedValueOnce([runRow()] as never)
        .mockResolvedValueOnce([{ id: RUN_ID }] as never);

      // Act
      const result = await listRuns();

      // Assert
      const query = vi.mocked(prisma.locationMigrationRun.findMany).mock.calls[0][0];
      expect(query).toMatchObject({ orderBy: { startedAt: "desc" }, take: 20 });
      expect(query?.select).not.toHaveProperty("excelFile");
      expect(result).toEqual([
        {
          id: RUN_ID,
          isDryRun: true,
          status: "COMPLETED",
          startedAt: new Date("2026-12-03T10:00:00Z"),
          completedAt: new Date("2026-12-03T10:00:05Z"),
          startedByEmail: "admin@example.com",
          dryRunId: null,
          failureReason: null,
          counts: { ogLocations: 11, aiLocations: 13, added: 1, changed: 2, idChanged: 3, removed: 4, unchanged: 5, notRemoved: 1 },
          blockingIssueCount: 1,
          movedRecords: { artefacts: 7, archivedArtefacts: 1, subscriptions: 2, locationMetadata: 0 },
          notRemoved: [{ locationId: 9, name: "In Use", artefacts: 1, archivedArtefacts: 0, subscriptions: 0 }],
          planHash: "a".repeat(64),
          hasExcel: true
        }
      ]);
    });

    it("should report no file when a completed run has counts but no stored Excel file", async () => {
      // Arrange
      vi.mocked(prisma.locationMigrationRun.findMany)
        .mockResolvedValueOnce([runRow()] as never)
        .mockResolvedValueOnce([] as never);

      // Act
      const [run] = await listRuns();

      // Assert
      expect(run.counts).not.toBeNull();
      expect(run.hasExcel).toBe(false);
      expect(prisma.locationMigrationRun.findMany).toHaveBeenLastCalledWith({
        where: { id: { in: [RUN_ID] }, excelFile: { not: null } },
        select: { id: true }
      });
    });

    it("should show a run that failed before any plan with no counts or file", async () => {
      // Arrange
      vi.mocked(prisma.locationMigrationRun.findMany).mockResolvedValueOnce([
        runRow({
          status: "FAILED",
          failureReason: "not-configured",
          ogLocationCount: null,
          aiLocationCount: null,
          addedCount: null,
          changedCount: null,
          idChangedCount: null,
          removedCount: null,
          unchangedCount: null,
          notRemovedCount: null,
          blockingIssueCount: null,
          dependentCounts: null,
          notRemoved: null,
          planHash: null
        })
      ] as never);
      vi.mocked(prisma.locationMigrationRun.findMany).mockResolvedValueOnce([] as never);

      // Act
      const [run] = await listRuns();

      // Assert
      expect(run).toMatchObject({ status: "FAILED", failureReason: "not-configured", counts: null, movedRecords: null, notRemoved: [], hasExcel: false });
    });

    it("should show a blank name for a not-removed location whose stored name is not text", async () => {
      // Arrange
      vi.mocked(prisma.locationMigrationRun.findMany)
        .mockResolvedValueOnce([runRow({ notRemoved: [{ locationId: 9, name: { text: "In Use" }, artefacts: 1 }] })] as never)
        .mockResolvedValueOnce([] as never);

      // Act
      const [run] = await listRuns();

      // Assert
      expect(run.notRemoved).toEqual([{ locationId: 9, name: "", artefacts: 1, archivedArtefacts: 0, subscriptions: 0 }]);
    });
  });

  describe("getLatestRun", () => {
    it("should return the most recent run, or null when there is none", async () => {
      // Arrange
      vi.mocked(prisma.locationMigrationRun.findFirst)
        .mockResolvedValueOnce(runRow() as never)
        .mockResolvedValueOnce(null);
      vi.mocked(prisma.locationMigrationRun.findMany).mockResolvedValueOnce([{ id: RUN_ID }] as never);

      // Act
      const latest = await getLatestRun();
      const none = await getLatestRun();

      // Assert
      expect(latest).toMatchObject({ id: RUN_ID, hasExcel: true });
      expect(none).toBeNull();
      expect(prisma.locationMigrationRun.findFirst).toHaveBeenCalledWith(expect.objectContaining({ orderBy: { startedAt: "desc" } }));
    });
  });

  describe("getRunExcel", () => {
    it("should return the Excel file with when and what kind of run it was", async () => {
      // Arrange
      vi.mocked(prisma.locationMigrationRun.findUnique).mockResolvedValue({
        excelFile: new Uint8Array([1, 2]),
        startedAt: new Date("2026-12-03T10:00:00Z"),
        isDryRun: false
      } as never);

      // Act
      const result = await getRunExcel(RUN_ID);

      // Assert
      expect(result).toEqual({ excelFile: Buffer.from([1, 2]), startedAt: new Date("2026-12-03T10:00:00Z"), isDryRun: false });
      expect(prisma.locationMigrationRun.findUnique).toHaveBeenCalledWith({
        where: { id: RUN_ID },
        select: { excelFile: true, startedAt: true, isDryRun: true }
      });
    });

    it.each([[null], [{ excelFile: null, startedAt: new Date(), isDryRun: true }]])("should return null when there is no file (%j)", async (row) => {
      // Arrange
      vi.mocked(prisma.locationMigrationRun.findUnique).mockResolvedValue(row as never);

      // Act & Assert
      expect(await getRunExcel(RUN_ID)).toBeNull();
    });
  });
});
