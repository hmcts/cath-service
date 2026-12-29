import { prisma } from "@hmcts/postgres-prisma";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  countFailuresByReason,
  countNotesByReason,
  countRunUsers,
  createRun,
  findActiveRun,
  findAllFailures,
  findAllNotes,
  findFailuresPageByReason,
  findLatestRun,
  findNotesPageByReason,
  findRecentRuns,
  findRunById,
  findRunUsers,
  findStaleRuns,
  finishRun,
  hasRunStartedSince,
  incrementTallies,
  markRunInterrupted,
  recordFailures,
  recordHeartbeat,
  recordNotes,
  recordRunUsers,
  setSourceTotals
} from "./run-queries.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: {
    $transaction: vi.fn(async (operations: unknown) => (Array.isArray(operations) ? Promise.all(operations) : operations)),
    migrationRun: { create: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), count: vi.fn() },
    migrationRunTally: { update: vi.fn() },
    migrationRunSkip: { upsert: vi.fn() },
    migrationFailure: { createMany: vi.fn(), findMany: vi.fn(), groupBy: vi.fn() },
    migrationRecordNote: { createMany: vi.fn(), findMany: vi.fn(), groupBy: vi.fn() },
    migrationRunUser: { createMany: vi.fn(), count: vi.fn(), findMany: vi.fn() }
  }
}));

const ACTOR = { userId: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";

describe("run-queries", () => {
  const originalHostname = process.env.HOSTNAME;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
    process.env.HOSTNAME = "cath-web-abc";
  });

  afterEach(() => {
    vi.useRealTimers();
    process.env.HOSTNAME = originalHostname;
  });

  it("should create an in-progress run holding the global lock, with a zero tally per record type", async () => {
    // Arrange
    vi.mocked(prisma.migrationRun.create).mockResolvedValue({ runId: RUN_ID } as never);

    // Act
    const runId = await createRun({ area: "USERS", mode: "DRY_RUN", options: { scope: "ALL" }, recordTypes: ["USER", "SUBSCRIPTION"], actor: ACTOR });

    // Assert
    expect(runId).toBe(RUN_ID);
    expect(prisma.migrationRun.create).toHaveBeenCalledWith({
      data: {
        area: "USERS",
        mode: "DRY_RUN",
        options: { scope: "ALL" },
        status: "IN_PROGRESS",
        activeLock: "MIGRATION",
        ownerPod: "cath-web-abc",
        heartbeatAt: new Date("2026-11-30T12:00:00Z"),
        startedByUserId: "admin-id",
        startedByEmail: "admin@example.com",
        startedByRole: "SYSTEM_ADMIN",
        startedByProvenance: "SSO",
        tallies: { create: [{ recordType: "USER" }, { recordType: "SUBSCRIPTION" }] }
      },
      select: { runId: true }
    });
  });

  it("should beat the heart only of a run that still holds the lock, and report that it does", async () => {
    // Arrange
    vi.mocked(prisma.migrationRun.updateMany).mockResolvedValueOnce({ count: 1 });

    // Act
    const isLockHeld = await recordHeartbeat(RUN_ID);

    // Assert
    expect(isLockHeld).toBe(true);
    expect(prisma.migrationRun.updateMany).toHaveBeenCalledWith({
      where: { runId: RUN_ID, activeLock: { not: null } },
      data: { heartbeatAt: new Date("2026-11-30T12:00:00Z") }
    });
  });

  it("should report a lost lock when the run was already recovered elsewhere", async () => {
    // Arrange
    vi.mocked(prisma.migrationRun.updateMany).mockResolvedValueOnce({ count: 0 });

    // Act
    const isLockHeld = await recordHeartbeat(RUN_ID);

    // Assert
    expect(isLockHeld).toBe(false);
  });

  it("should set the source totals and increment the tallies of each record type", async () => {
    // Act
    await setSourceTotals(RUN_ID, { USER: 8, SUBSCRIPTION: 12 });
    await incrementTallies(RUN_ID, { USER: { migrated: 1, skipped: 2, failed: 3 } }, {});

    // Assert
    expect(prisma.migrationRunTally.update).toHaveBeenCalledWith({
      where: { runId_recordType: { runId: RUN_ID, recordType: "SUBSCRIPTION" } },
      data: { sourceTotal: 12 }
    });
    expect(prisma.migrationRunTally.update).toHaveBeenCalledWith({
      where: { runId_recordType: { runId: RUN_ID, recordType: "USER" } },
      data: { migrated: { increment: 1 }, skipped: { increment: 2 }, failed: { increment: 3 } }
    });
  });

  it("should add each skip reason count in the same transaction as the tallies, leaving out zero counts", async () => {
    // Act
    await incrementTallies(
      RUN_ID,
      { USER: { migrated: 0, skipped: 2, failed: 0 }, SUBSCRIPTION: { migrated: 0, skipped: 3, failed: 0 } },
      { USER: { THIRD_PARTY: 2 }, SUBSCRIPTION: { THIRD_PARTY: 1, NON_EMAIL_CHANNEL: 2, ALREADY_IN_AI_CATH: 0 } }
    );

    // Assert
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(vi.mocked(prisma.$transaction).mock.calls[0][0]).toHaveLength(5);
    expect(prisma.migrationRunSkip.upsert).toHaveBeenCalledTimes(3);
    expect(prisma.migrationRunSkip.upsert).toHaveBeenCalledWith({
      where: { runId_recordType_reason: { runId: RUN_ID, recordType: "SUBSCRIPTION", reason: "NON_EMAIL_CHANNEL" } },
      create: { runId: RUN_ID, recordType: "SUBSCRIPTION", reason: "NON_EMAIL_CHANNEL", count: 2 },
      update: { count: { increment: 2 } }
    });
    expect(prisma.migrationRunSkip.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { runId_recordType_reason: { runId: RUN_ID, recordType: "USER", reason: "THIRD_PARTY" } } })
    );
    expect(prisma.migrationRunSkip.upsert).not.toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ reason: "ALREADY_IN_AI_CATH" }) })
    );
  });

  it("should select each run's skip reasons with its tallies", async () => {
    // Act
    await findRunById(RUN_ID);

    // Assert
    expect(prisma.migrationRun.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ select: expect.objectContaining({ skips: { select: { recordType: true, reason: true, count: true } } }) })
    );
  });

  it("should record failures against the run and skip an empty list", async () => {
    // Act
    await recordFailures(RUN_ID, []);
    await recordFailures(RUN_ID, [{ recordType: "USER", sourceId: "user-1", reason: "UNMAPPED_ROLE" }]);

    // Assert
    expect(prisma.migrationFailure.createMany).toHaveBeenCalledTimes(1);
    expect(prisma.migrationFailure.createMany).toHaveBeenCalledWith({
      data: [{ recordType: "USER", sourceId: "user-1", reason: "UNMAPPED_ROLE", runId: RUN_ID }]
    });
  });

  it("should finish a run and release the lock only if it still holds it", async () => {
    // Arrange
    vi.mocked(prisma.migrationRun.updateMany).mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });

    // Act
    const first = await finishRun(RUN_ID, { status: "COMPLETED" });
    const second = await finishRun(RUN_ID, { status: "FAILED", failureReason: "UNEXPECTED_ERROR" });

    // Assert
    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(prisma.migrationRun.updateMany).toHaveBeenNthCalledWith(1, {
      where: { runId: RUN_ID, activeLock: { not: null } },
      data: { status: "COMPLETED", failureReason: null, activeLock: null, finishedAt: new Date("2026-11-30T12:00:00Z") }
    });
  });

  it("should find stale runs and mark one interrupted only while its heartbeat is still stale", async () => {
    // Arrange
    const cutoff = new Date("2026-11-30T11:58:00Z");
    vi.mocked(prisma.migrationRun.findMany).mockResolvedValue([{ runId: RUN_ID }] as never);
    vi.mocked(prisma.migrationRun.updateMany).mockResolvedValue({ count: 1 });

    // Act
    const stale = await findStaleRuns(cutoff);
    const isMarked = await markRunInterrupted(RUN_ID, cutoff);

    // Assert
    expect(stale).toEqual([{ runId: RUN_ID }]);
    expect(prisma.migrationRun.findMany).toHaveBeenCalledWith({ where: { activeLock: { not: null }, heartbeatAt: { lt: cutoff } }, select: { runId: true } });
    expect(isMarked).toBe(true);
    expect(prisma.migrationRun.updateMany).toHaveBeenCalledWith({
      where: { runId: RUN_ID, activeLock: { not: null }, heartbeatAt: { lt: cutoff } },
      data: { status: "FAILED", failureReason: "INTERRUPTED", activeLock: null, finishedAt: new Date("2026-11-30T12:00:00Z") }
    });
  });

  it("should find the run holding the lock, whatever its area", async () => {
    // Act
    await findActiveRun();

    // Assert
    expect(prisma.migrationRun.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { activeLock: { not: null } } }));
  });

  it("should find a run by ID and recent runs of an area, newest first", async () => {
    // Act
    await findRunById(RUN_ID);
    await findRecentRuns("USERS", { modes: ["MIGRATE", "DRY_RUN"], take: 20 });

    // Assert
    expect(prisma.migrationRun.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { runId: RUN_ID } }));
    expect(prisma.migrationRun.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { area: "USERS", mode: { in: ["MIGRATE", "DRY_RUN"] } }, orderBy: { startedAt: "desc" }, take: 20 })
    );
  });

  it("should filter the latest run by status, scope and having source totals", async () => {
    // Act
    await findLatestRun("USERS", { modes: ["DRY_RUN"], status: ["COMPLETED"], scope: "ALL", hasSourceTotals: true });
    await findLatestRun("USERS", { modes: ["MIGRATE"] });

    // Assert
    expect(prisma.migrationRun.findFirst).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: {
          area: "USERS",
          mode: { in: ["DRY_RUN"] },
          status: { in: ["COMPLETED"] },
          options: { path: ["scope"], equals: "ALL" },
          tallies: { some: { sourceTotal: { not: null } } }
        }
      })
    );
    expect(prisma.migrationRun.findFirst).toHaveBeenNthCalledWith(2, expect.objectContaining({ where: { area: "USERS", mode: { in: ["MIGRATE"] } } }));
  });

  it("should match the run's options exactly when given, instead of the scope", async () => {
    // Arrange
    const options = { scope: "DATE_RANGE", changedFrom: "2001-01-01", changedTo: "2001-01-31" };

    // Act
    await findLatestRun("REVERSE_USERS", { modes: ["DRY_RUN"], status: ["COMPLETED", "COMPLETED_WITH_ERRORS"], options, scope: "ALL" });

    // Assert
    expect(prisma.migrationRun.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { area: "REVERSE_USERS", mode: { in: ["DRY_RUN"] }, status: { in: ["COMPLETED", "COMPLETED_WITH_ERRORS"] }, options: { equals: options } },
        orderBy: { startedAt: "desc" }
      })
    );
  });

  it.each([
    { count: 1, expected: true },
    { count: 0, expected: false }
  ])("should say whether a run of the area and mode started after the given time ($count found)", async ({ count, expected }) => {
    // Arrange
    vi.mocked(prisma.migrationRun.count).mockResolvedValue(count);
    const since = new Date("2026-11-30T10:00:00Z");

    // Act
    const result = await hasRunStartedSince("REVERSE_USERS", "MIGRATE", since);

    // Assert
    expect(result).toBe(expected);
    expect(prisma.migrationRun.count).toHaveBeenCalledWith({ where: { area: "REVERSE_USERS", mode: "MIGRATE", startedAt: { gt: since } } });
  });

  it("should count a run's failures, and those with a detail, by reason", async () => {
    // Arrange
    vi.mocked(prisma.migrationFailure.groupBy).mockResolvedValue([
      { reason: "UNMAPPED_ROLE", _count: { _all: 3, detail: 3 } },
      { reason: "LOCATION_NOT_FOUND", _count: { _all: 120, detail: 0 } }
    ] as never);

    // Act
    const counts = await countFailuresByReason(RUN_ID);

    // Assert
    expect(prisma.migrationFailure.groupBy).toHaveBeenCalledWith({ by: ["reason"], where: { runId: RUN_ID }, _count: { _all: true, detail: true } });
    expect(counts).toEqual([
      { reason: "UNMAPPED_ROLE", total: 3, withDetail: 3 },
      { reason: "LOCATION_NOT_FOUND", total: 120, withDetail: 0 }
    ]);
  });

  it("should page one reason's failures in created order", async () => {
    // Arrange
    vi.mocked(prisma.migrationFailure.findMany).mockResolvedValue([{ sourceId: "a" }] as never);

    // Act
    const failures = await findFailuresPageByReason(RUN_ID, "LOCATION_NOT_FOUND", 3, 50);

    // Assert
    expect(failures).toEqual([{ sourceId: "a" }]);
    expect(prisma.migrationFailure.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { runId: RUN_ID, reason: "LOCATION_NOT_FOUND" },
        orderBy: [{ createdAt: "asc" }, { failureId: "asc" }],
        skip: 100,
        take: 50
      })
    );
  });

  it("should find every failure in the run, or only one reason's", async () => {
    // Arrange
    vi.mocked(prisma.migrationFailure.findMany).mockResolvedValue([] as never);

    // Act
    await findAllFailures(RUN_ID);
    await findAllFailures(RUN_ID, "UNMAPPED_ROLE");

    // Assert
    const order = [{ createdAt: "asc" }, { failureId: "asc" }];
    expect(prisma.migrationFailure.findMany).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: { runId: RUN_ID }, orderBy: order }));
    expect(prisma.migrationFailure.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: { runId: RUN_ID, reason: "UNMAPPED_ROLE" }, orderBy: order })
    );
    expect(prisma.migrationFailure.findMany).not.toHaveBeenCalledWith(expect.objectContaining({ skip: expect.anything() }));
  });
  describe("record notes", () => {
    it("should write each note with the run ID", async () => {
      // Arrange
      const notes = [
        { recordType: "ARTEFACT", sourceId: "a1", kind: "NOT_MIGRATED", reason: "TEST_LOCATION", detail: "location 999" },
        { recordType: "ARTEFACT", sourceId: "a2", kind: "NOT_MIGRATED", reason: "NO_MATCH_LOCATION" }
      ];

      // Act
      await recordNotes(RUN_ID, notes);

      // Assert
      expect(prisma.migrationRecordNote.createMany).toHaveBeenCalledWith({ data: notes.map((note) => ({ ...note, runId: RUN_ID })) });
    });

    it("should write nothing when there are no notes", async () => {
      // Act
      await recordNotes(RUN_ID, []);

      // Assert
      expect(prisma.migrationRecordNote.createMany).not.toHaveBeenCalled();
    });

    it("should count a kind of note by reason", async () => {
      // Arrange
      vi.mocked(prisma.migrationRecordNote.groupBy).mockResolvedValue([{ reason: "TEST_LOCATION", _count: { _all: 3 } }] as never);

      // Act
      const counts = await countNotesByReason(RUN_ID, "NOT_MIGRATED");

      // Assert
      expect(counts).toEqual([{ reason: "TEST_LOCATION", total: 3 }]);
      expect(prisma.migrationRecordNote.groupBy).toHaveBeenCalledWith({
        by: ["reason"],
        where: { runId: RUN_ID, kind: "NOT_MIGRATED" },
        _count: { _all: true }
      });
    });

    it("should page a reason's notes in created order", async () => {
      // Arrange
      vi.mocked(prisma.migrationRecordNote.findMany).mockResolvedValue([]);

      // Act
      await findNotesPageByReason(RUN_ID, "NOT_MIGRATED", "TEST_LOCATION", 3, 25);

      // Assert
      expect(prisma.migrationRecordNote.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { runId: RUN_ID, kind: "NOT_MIGRATED", reason: "TEST_LOCATION" },
          orderBy: [{ createdAt: "asc" }, { noteId: "asc" }],
          skip: 50,
          take: 25
        })
      );
    });

    it("should find every note of a kind, optionally for one reason", async () => {
      // Arrange
      vi.mocked(prisma.migrationRecordNote.findMany).mockResolvedValue([]);

      // Act
      await findAllNotes(RUN_ID, "NOT_MIGRATED");
      await findAllNotes(RUN_ID, "NOT_MIGRATED", "TEST_LOCATION");

      // Assert
      expect(vi.mocked(prisma.migrationRecordNote.findMany).mock.calls.map(([args]) => args?.where)).toEqual([
        { runId: RUN_ID, kind: "NOT_MIGRATED" },
        { runId: RUN_ID, kind: "NOT_MIGRATED", reason: "TEST_LOCATION" }
      ]);
    });
  });

  describe("run users", () => {
    const RUN_USER = {
      ogUserId: "pip-1",
      aiUserId: null,
      userProvenance: "PI_AAD",
      role: "VERIFIED",
      outcome: "NEW",
      reason: null,
      differingFields: [],
      subscriptionsAdded: 1,
      subscriptionsInAi: 0,
      subscriptionsSkipped: 0,
      subscriptionsFailed: 0,
      listTypesAdded: [],
      listLanguagesAdded: [],
      listTypesFailed: 0
    };

    it("should record a batch's users against the run", async () => {
      // Act
      await recordRunUsers(RUN_ID, [RUN_USER]);

      // Assert
      expect(prisma.migrationRunUser.createMany).toHaveBeenCalledWith({ data: [{ ...RUN_USER, runId: RUN_ID }] });
    });

    it("should not write when a batch has no users", async () => {
      // Act
      await recordRunUsers(RUN_ID, []);

      // Assert
      expect(prisma.migrationRunUser.createMany).not.toHaveBeenCalled();
    });

    it("should count the run's users", async () => {
      // Arrange
      vi.mocked(prisma.migrationRunUser.count).mockResolvedValue(4);

      // Act
      const count = await countRunUsers(RUN_ID);

      // Assert
      expect(count).toBe(4);
      expect(prisma.migrationRunUser.count).toHaveBeenCalledWith({ where: { runId: RUN_ID } });
    });

    it("should find the run's users in the order they were recorded", async () => {
      // Arrange
      vi.mocked(prisma.migrationRunUser.findMany).mockResolvedValue([RUN_USER] as never);

      // Act
      const users = await findRunUsers(RUN_ID);

      // Assert
      expect(users).toEqual([RUN_USER]);
      expect(prisma.migrationRunUser.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { runId: RUN_ID }, orderBy: [{ createdAt: "asc" }, { ogUserId: "asc" }] })
      );
    });

    it("should find only the run's users with an outcome when one is given", async () => {
      // Arrange
      vi.mocked(prisma.migrationRunUser.findMany).mockResolvedValue([] as never);

      // Act
      await findRunUsers(RUN_ID, { outcome: "EXISTING" });

      // Assert
      expect(prisma.migrationRunUser.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { runId: RUN_ID, outcome: "EXISTING" } }));
    });
  });
});
