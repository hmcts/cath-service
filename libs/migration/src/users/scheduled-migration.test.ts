import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PipUnavailableError } from "../run/pip-unavailable-error.js";
import { logRunFinished, logScheduledRunStarted } from "../run/run-audit.js";
import {
  createRun,
  findActiveRun,
  findLastSuccessfulRunStart,
  findRunById,
  findStaleRuns,
  finishRun,
  incrementTallies,
  type NewRun,
  setSourceTotals,
  type TallyCounts
} from "../run/run-queries.js";
import { loadReferenceData } from "./reference-data.js";
import { runScheduledUserMigration } from "./scheduled-migration.js";
import type { SourceUser } from "./source.js";
import { createUserSource } from "./source-factory.js";
import { findExistingUsers, findSubscriptionKeys, writeMigratedUser } from "./target-queries.js";

vi.mock("../run/run-queries.js", () => ({
  createRun: vi.fn(),
  findActiveRun: vi.fn(),
  findLastSuccessfulRunStart: vi.fn(),
  findRunById: vi.fn(),
  findStaleRuns: vi.fn(async () => []),
  finishRun: vi.fn(),
  incrementTallies: vi.fn(),
  markRunInterrupted: vi.fn(),
  recordFailures: vi.fn(),
  recordHeartbeat: vi.fn(async () => true),
  recordRunUsers: vi.fn(),
  setSourceTotals: vi.fn()
}));

vi.mock("../run/run-audit.js", () => ({ logRunFinished: vi.fn(), logScheduledRunStarted: vi.fn() }));
vi.mock("./source-factory.js", () => ({ createUserSource: vi.fn() }));
vi.mock("./reference-data.js", () => ({ loadReferenceData: vi.fn() }));
vi.mock("./target-queries.js", () => ({
  findExistingUsers: vi.fn(),
  findListTypePreferences: vi.fn(async () => new Map()),
  findSubscriptionKeys: vi.fn(),
  writeMigratedUser: vi.fn()
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const NOW = new Date("2026-12-03T02:00:00Z");
const WATERMARK = new Date("2026-12-02T02:00:00Z");
const REFERENCE = { locationIds: new Set([9001, 9002]), listTypeIdByName: new Map<string, number>() };

const NEW_USER: SourceUser = {
  userId: "a0000000-0000-4000-8000-000000000001",
  userProvenance: "PI_AAD",
  provenanceUserId: "new-user",
  email: "new@example.com",
  roles: "VERIFIED",
  createdDate: "2026-12-02T10:00:00Z",
  subscriptions: [{ channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "9001" }]
};

// Migrated by an earlier run, and has since signed in to OG CaTH and added a subscription
const EARLIER_USER: SourceUser = {
  userId: "a0000000-0000-4000-8000-000000000002",
  userProvenance: "PI_AAD",
  provenanceUserId: "earlier-user",
  email: "earlier@example.com",
  roles: "VERIFIED",
  createdDate: "2025-01-01T00:00:00Z",
  lastSignedInDate: "2026-12-02T12:00:00Z",
  subscriptions: [
    { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "9001" },
    { channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "9002" }
  ]
};

// What AI CaTH holds: user ID by provenance ID, and each user's subscription keys. The fake write adds to it.
let aiCath: Map<string, { userId: string; keys: Set<string> }>;
let storedRun: StoredRun | undefined;

describe("runScheduledUserMigration", () => {
  let fetchUsers: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
    storedRun = undefined;
    aiCath = new Map([["earlier-user", { userId: EARLIER_USER.userId as string, keys: new Set(["LOCATION_ID|9001"]) }]]);

    fetchUsers = vi.fn(async () => [NEW_USER, EARLIER_USER]);
    vi.mocked(createUserSource).mockReturnValue({ fetchUsers });
    vi.mocked(loadReferenceData).mockResolvedValue(REFERENCE);
    vi.mocked(findLastSuccessfulRunStart).mockResolvedValue(WATERMARK);
    givenRunTable();
    givenAiCathTable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should refuse to run with no watermark, creating no run and never calling OG CaTH", async () => {
    // Arrange
    vi.mocked(findLastSuccessfulRunStart).mockResolvedValue(null);

    // Act
    const result = await runScheduledUserMigration(NOW);

    // Assert
    expect(result).toEqual({ kind: "no-watermark" });
    expect(createRun).not.toHaveBeenCalled();
    expect(createUserSource).not.toHaveBeenCalled();
    expect(logScheduledRunStarted).not.toHaveBeenCalled();
  });

  it("should not start when asked to stop before the run is tracked, taking no lock and never calling OG CaTH", async () => {
    // Arrange
    const controller = new AbortController();
    controller.abort();

    // Act
    const result = await runScheduledUserMigration(NOW, controller.signal);

    // Assert
    expect(result).toEqual({ kind: "stopped-before-start" });
    expect(createRun).not.toHaveBeenCalled();
    expect(createUserSource).not.toHaveBeenCalled();
    expect(logScheduledRunStarted).not.toHaveBeenCalled();
  });

  it("should end the run as interrupted, without calling OG CaTH, when asked to stop while the start is being audited", async () => {
    // Arrange
    const controller = new AbortController();
    vi.mocked(logScheduledRunStarted).mockImplementation(async () => {
      controller.abort();
    });

    // Act
    const result = await runScheduledUserMigration(NOW, controller.signal);

    // Assert
    expect(result).toMatchObject({ kind: "finished", status: "FAILED", failureReason: "INTERRUPTED" });
    expect(fetchUsers).not.toHaveBeenCalled();
    expect(writeMigratedUser).not.toHaveBeenCalled();
  });

  it("should start a scheduled run with no actor, over the window from the watermark, and audit its start", async () => {
    // Act
    await runScheduledUserMigration(NOW);

    // Assert
    const options = { scope: "DATE_RANGE", lastSignedInFrom: "2026-12-01", lastSignedInTo: "2026-12-03", watermark: WATERMARK.toISOString() };
    expect(findLastSuccessfulRunStart).toHaveBeenCalledWith("USERS");
    expect(createRun).toHaveBeenCalledWith({
      area: "USERS",
      mode: "MIGRATE",
      options,
      recordTypes: ["USER", "SUBSCRIPTION"],
      actor: null,
      triggerType: "SCHEDULED"
    });
    expect(logScheduledRunStarted).toHaveBeenCalledWith(RUN_ID, "MIGRATE", options);
    expect(fetchUsers).toHaveBeenCalledWith({ lastSignedInFrom: "2026-12-01", lastSignedInTo: "2026-12-03" });
  });

  it("should migrate a new user and a new subscription for a user migrated earlier, then create nothing when run again", async () => {
    // Act
    const first = await runScheduledUserMigration(NOW);

    // Assert
    expect(first).toEqual({
      kind: "finished",
      runId: RUN_ID,
      status: "COMPLETED",
      tallies: { USER: { migrated: 1, skipped: 1, failed: 0 }, SUBSCRIPTION: { migrated: 2, skipped: 1, failed: 0 } }
    });
    const writes = vi.mocked(writeMigratedUser).mock.calls.map(([plan]) => ({
      userProvenanceId: plan.user.userProvenanceId,
      existingUserId: plan.existingUserId,
      subscriptions: plan.subscriptions.map((subscription) => subscription.searchValue)
    }));
    expect(writes).toEqual([
      { userProvenanceId: "new-user", existingUserId: undefined, subscriptions: ["9001"] },
      { userProvenanceId: "earlier-user", existingUserId: EARLIER_USER.userId, subscriptions: ["9002"] }
    ]);

    // Act
    vi.mocked(writeMigratedUser).mockClear();
    const second = await runScheduledUserMigration(NOW);

    // Assert
    expect(second).toEqual({
      kind: "finished",
      runId: RUN_ID,
      status: "COMPLETED",
      tallies: { USER: { migrated: 0, skipped: 2, failed: 0 }, SUBSCRIPTION: { migrated: 0, skipped: 3, failed: 0 } }
    });
    expect(vi.mocked(writeMigratedUser).mock.calls.every(([plan]) => plan.existingUserId && plan.subscriptions.length === 0)).toBe(true);
    expect(aiCath.get("new-user")?.keys).toEqual(new Set(["LOCATION_ID|9001"]));
    expect(aiCath.get("earlier-user")?.keys).toEqual(new Set(["LOCATION_ID|9001", "LOCATION_ID|9002"]));
  });

  // That a FAILED run leaves the watermark where it was is proved by the query filter in run-queries.test.ts
  it("should report a run that could not reach OG CaTH as failed, with a scheduled finish audit", async () => {
    // Arrange
    fetchUsers.mockRejectedValue(new PipUnavailableError("unreachable"));

    // Act
    const result = await runScheduledUserMigration(NOW);

    // Assert
    expect(result).toMatchObject({ kind: "finished", status: "FAILED", failureReason: "SOURCE_UNAVAILABLE" });
    expect(logRunFinished).toHaveBeenCalledWith(expect.objectContaining({ triggerType: "SCHEDULED" }), expect.anything(), expect.anything());
  });

  it("should report a run stopped by the failure threshold as failed with THRESHOLD_EXCEEDED", async () => {
    // Arrange
    const failingUsers: SourceUser[] = Array.from({ length: 501 }, (_, index) => ({
      userId: `b0000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      userProvenance: "PI_AAD",
      provenanceUserId: `unmapped-${index}`,
      email: `unmapped-${index}@example.com`,
      roles: "NOT_A_ROLE"
    }));
    fetchUsers.mockResolvedValue(failingUsers);

    // Act
    const result = await runScheduledUserMigration(NOW);

    // Assert
    expect(result).toMatchObject({ kind: "finished", status: "FAILED", failureReason: "THRESHOLD_EXCEEDED" });
  });

  it("should report completed with errors when some records fail below the threshold", async () => {
    // Arrange
    fetchUsers.mockResolvedValue([
      NEW_USER,
      { ...NEW_USER, userId: "c0000000-0000-4000-8000-000000000001", provenanceUserId: "bad-role", roles: "NOT_A_ROLE" }
    ]);

    // Act
    const result = await runScheduledUserMigration(NOW);

    // Assert
    expect(result).toMatchObject({ kind: "finished", status: "COMPLETED_WITH_ERRORS", tallies: { USER: { migrated: 1, failed: 1 } } });
  });

  it("should do nothing when another migration holds the lock, creating no run and never calling OG CaTH", async () => {
    // Arrange
    vi.mocked(createRun).mockRejectedValue(Object.assign(new Error("Unique constraint failed"), { code: "P2002" }));
    vi.mocked(findActiveRun).mockResolvedValue({
      runId: "other-run",
      area: "USERS",
      mode: "MIGRATE",
      triggerType: "MANUAL",
      startedByEmail: "admin@example.com",
      startedAt: NOW
    });

    // Act
    const result = await runScheduledUserMigration(NOW);

    // Assert
    expect(result).toEqual({ kind: "already-running", activeRunId: "other-run" });
    expect(createUserSource).not.toHaveBeenCalled();
    expect(logScheduledRunStarted).not.toHaveBeenCalled();
    expect(storedRun).toBeUndefined();
  });

  it("should report the run as failed when the runner could not finish it and it is still in progress", async () => {
    // Arrange
    vi.mocked(finishRun).mockResolvedValue(false);

    // Act
    const result = await runScheduledUserMigration(NOW);

    // Assert
    expect(result).toMatchObject({ kind: "finished", runId: RUN_ID, status: "FAILED", failureReason: "UNEXPECTED_ERROR" });
  });

  it("should report the run as failed when its row can no longer be read after it finished", async () => {
    // Arrange
    vi.mocked(findRunById).mockImplementation(async () => (vi.mocked(finishRun).mock.calls.length > 0 ? null : toRecord(storedRun!)));

    // Act
    const result = await runScheduledUserMigration(NOW);

    // Assert
    expect(result).toEqual({ kind: "finished", runId: RUN_ID, status: "FAILED", tallies: {} });
  });
});

// A one-row migration_run table: each run replaces the last, which is all these tests need
function givenRunTable() {
  vi.mocked(createRun).mockImplementation(async (run) => {
    storedRun = { run, status: "IN_PROGRESS", failureReason: null, tallies: Object.fromEntries(run.recordTypes.map((type) => [type, zero()])) };
    return RUN_ID;
  });
  vi.mocked(findRunById).mockImplementation(async () => (storedRun ? toRecord(storedRun) : null));
  vi.mocked(findStaleRuns).mockResolvedValue([]);
  vi.mocked(setSourceTotals).mockResolvedValue(undefined);
  vi.mocked(incrementTallies).mockImplementation(async (_runId, tallies) => {
    for (const [type, counts] of Object.entries(tallies)) {
      const current = storedRun!.tallies[type];
      storedRun!.tallies[type] = {
        migrated: current.migrated + counts.migrated,
        skipped: current.skipped + counts.skipped,
        failed: current.failed + counts.failed
      };
    }
  });
  vi.mocked(finishRun).mockImplementation(async (_runId, outcome) => {
    storedRun!.status = outcome.status;
    storedRun!.failureReason = outcome.failureReason ?? null;
    return true;
  });
}

// Mirrors writeMigratedUser: the user first, then only the subscriptions AI CaTH does not hold yet
function givenAiCathTable() {
  vi.mocked(findExistingUsers).mockImplementation(async (provenanceIds) => ({
    userIdByProvenanceId: new Map(provenanceIds.flatMap((id) => (aiCath.has(id) ? [[id, aiCath.get(id)!.userId] as [string, string]] : []))),
    takenUserIds: new Set([...aiCath.values()].map((entry) => entry.userId)),
    detailsByUserId: new Map()
  }));
  vi.mocked(findSubscriptionKeys).mockImplementation(async (userIds) => {
    const entries = [...aiCath.values()].filter((entry) => userIds.includes(entry.userId));
    return new Map(entries.map((entry) => [entry.userId, new Set(entry.keys)]));
  });
  vi.mocked(writeMigratedUser).mockImplementation(async (plan) => {
    const existing = aiCath.get(plan.user.userProvenanceId);
    const entry = existing ?? { userId: plan.user.userId, keys: new Set<string>() };
    const created = plan.subscriptions.filter((subscription) => !entry.keys.has(`${subscription.searchType}|${subscription.searchValue}`));
    for (const subscription of created) entry.keys.add(`${subscription.searchType}|${subscription.searchValue}`);
    aiCath.set(plan.user.userProvenanceId, entry);
    return { kind: "written", userId: entry.userId, isUserCreated: !existing, subscriptionsCreated: created.length, subscriptionsRemoved: 0 };
  });
}

function toRecord(stored: StoredRun) {
  return {
    runId: RUN_ID,
    area: stored.run.area,
    mode: stored.run.mode,
    options: stored.run.options,
    status: stored.status,
    failureReason: stored.failureReason,
    triggerType: stored.run.triggerType ?? "MANUAL",
    startedByUserId: null,
    startedByEmail: null,
    startedByRole: null,
    startedByProvenance: null,
    tallies: Object.entries(stored.tallies).map(([recordType, counts]) => ({ recordType, sourceTotal: null, ...counts })),
    skips: []
  } as never;
}

function zero(): TallyCounts {
  return { migrated: 0, skipped: 0, failed: 0 };
}

interface StoredRun {
  run: NewRun;
  status: string;
  failureReason: string | null;
  tallies: Record<string, TallyCounts>;
}
