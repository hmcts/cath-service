import { prisma } from "@hmcts/postgres-prisma";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findActiveRun, findLatestRun } from "../run/run-queries.js";
import { getUserMigrationSummary } from "./summary.js";

vi.mock("@hmcts/postgres-prisma", () => ({
  prisma: { user: { count: vi.fn() }, subscription: { count: vi.fn() } }
}));

vi.mock("../run/run-queries.js", () => ({
  findActiveRun: vi.fn(),
  findLatestRun: vi.fn()
}));

vi.mock("./user-migration.js", () => ({ USER_MIGRATION_AREA: "USERS" }));

const NINE_AM = new Date("2026-11-30T09:00:00Z");
const TEN_AM = new Date("2026-11-30T10:00:00Z");
const ELEVEN_AM = new Date("2026-11-30T11:00:00Z");

function buildRun(overrides: Partial<TestRun> = {}): TestRun {
  return {
    runId: "run-1",
    mode: "DRY_RUN",
    options: { scope: "ALL" },
    status: "COMPLETED_WITH_ERRORS",
    startedAt: TEN_AM,
    triggerType: "MANUAL",
    startedByEmail: "admin@example.com",
    tallies: [
      { recordType: "USER", sourceTotal: 8, migrated: 6, skipped: 1, failed: 1 },
      { recordType: "SUBSCRIPTION", sourceTotal: 12, migrated: 7, skipped: 3, failed: 2 }
    ],
    ...overrides
  };
}

// Applies the filter the way findLatestRun's query does, so each test states the runs in the database
function givenRuns(...runs: TestRun[]) {
  vi.mocked(findLatestRun).mockImplementation(async (_area, filter) => {
    const matching = runs
      .filter((run) => filter.modes.includes(run.mode))
      .filter((run) => !filter.status || filter.status.includes(run.status))
      .filter((run) => !filter.scope || run.options.scope === filter.scope)
      .filter((run) => !filter.hasSourceTotals || run.tallies.some((tally) => tally.sourceTotal !== null))
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
    return (matching[0] ?? null) as never;
  });
}

describe("getUserMigrationSummary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.user.count).mockResolvedValue(40);
    vi.mocked(prisma.subscription.count).mockResolvedValue(90);
    vi.mocked(findActiveRun).mockResolvedValue(null);
  });

  it("should combine live AI CaTH counts with the OG CaTH and would-migrate counts from the latest all-users dry run", async () => {
    // Arrange
    const dryRun = buildRun({ startedByEmail: "dry-runner@example.com" });
    givenRuns(dryRun);

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary).toEqual({
      aiCath: { users: 40, subscriptions: 90 },
      ogCath: { users: 8, subscriptions: 12, asAt: TEN_AM },
      wouldMigrate: { users: 6, subscriptions: 7, asAt: TEN_AM, startedByEmail: "dry-runner@example.com" },
      lastMigration: undefined,
      latestRun: dryRun,
      activeRun: null
    });
    expect(findLatestRun).toHaveBeenCalledWith("USERS", { modes: ["MIGRATE", "DRY_RUN"], scope: "ALL", hasSourceTotals: true });
    expect(findLatestRun).toHaveBeenCalledWith("USERS", { modes: ["DRY_RUN"], status: ["COMPLETED", "COMPLETED_WITH_ERRORS"], scope: "ALL" });
  });

  it("should carry a scheduled last migration's trigger and its null email", async () => {
    // Arrange
    const scheduled = buildRun({ runId: "run-3", mode: "MIGRATE", triggerType: "SCHEDULED", startedByEmail: null, startedAt: ELEVEN_AM, status: "COMPLETED" });
    givenRuns(buildRun(), scheduled);

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary.lastMigration).toEqual({ runId: "run-3", startedAt: ELEVEN_AM, triggerType: "SCHEDULED", startedByEmail: null, status: "COMPLETED" });
  });

  it("should leave the would-migrate counts out once a migration has run since the dry run", async () => {
    // Arrange
    const migration = buildRun({ runId: "run-2", mode: "MIGRATE", options: { scope: "INDIVIDUAL", query: "a@example.com" }, startedAt: ELEVEN_AM });
    givenRuns(buildRun(), migration);

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary.wouldMigrate).toBeUndefined();
    expect(summary.lastMigration).toEqual({
      runId: "run-2",
      startedAt: ELEVEN_AM,
      triggerType: "MANUAL",
      startedByEmail: "admin@example.com",
      status: "COMPLETED_WITH_ERRORS"
    });
  });

  it("should leave the would-migrate counts out while a migration started after the dry run is still running", async () => {
    // Arrange
    givenRuns(buildRun(), buildRun({ runId: "run-2", mode: "MIGRATE", status: "IN_PROGRESS", startedAt: ELEVEN_AM }));

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary.wouldMigrate).toBeUndefined();
  });

  it("should keep the would-migrate counts when the last migration ran before the dry run", async () => {
    // Arrange
    givenRuns(buildRun({ runId: "run-0", mode: "MIGRATE", startedAt: NINE_AM }), buildRun());

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary.wouldMigrate).toEqual({ users: 6, subscriptions: 7, asAt: TEN_AM, startedByEmail: "admin@example.com" });
    expect(summary.lastMigration?.startedAt).toEqual(NINE_AM);
  });

  it("should leave everything from OG CaTH out when nothing has run yet", async () => {
    // Arrange
    givenRuns();

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary).toEqual({
      aiCath: { users: 40, subscriptions: 90 },
      ogCath: undefined,
      wouldMigrate: undefined,
      lastMigration: undefined,
      latestRun: undefined,
      activeRun: null
    });
  });

  it("should ignore a dry run still in progress and use the latest finished one", async () => {
    // Arrange
    const inProgress = buildRun({ runId: "run-2", status: "IN_PROGRESS", startedAt: ELEVEN_AM, tallies: [] });
    givenRuns(buildRun({ startedAt: NINE_AM }), inProgress);

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary.wouldMigrate).toEqual({ users: 6, subscriptions: 7, asAt: NINE_AM, startedByEmail: "admin@example.com" });
  });

  it("should ignore a dry run that failed part way", async () => {
    // Arrange
    givenRuns(buildRun({ status: "FAILED" }));

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary.wouldMigrate).toBeUndefined();
  });

  it("should ignore a dry run of a date range", async () => {
    // Arrange
    const dateRange = { scope: "DATE_RANGE", lastSignedInFrom: "2026-01-01", lastSignedInTo: "2026-02-01" };
    givenRuns(buildRun({ startedAt: NINE_AM }), buildRun({ runId: "run-2", options: dateRange, startedAt: ELEVEN_AM }));

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary.wouldMigrate?.asAt).toEqual(NINE_AM);
  });

  it("should leave the would-migrate counts out when the only dry run is of a date range", async () => {
    // Arrange
    givenRuns(buildRun({ options: { scope: "DATE_RANGE", lastSignedInFrom: "2026-01-01", lastSignedInTo: "2026-02-01" } }));

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary.wouldMigrate).toBeUndefined();
    expect(summary.ogCath).toBeUndefined();
  });

  it("should take the OG CaTH counts from the latest all-users run that has source totals, whatever its mode", async () => {
    // Arrange
    const migration = buildRun({
      runId: "run-2",
      mode: "MIGRATE",
      startedAt: ELEVEN_AM,
      tallies: [{ recordType: "USER", sourceTotal: 9, migrated: 6, skipped: 2, failed: 1 }]
    });
    const unreachable = buildRun({ runId: "run-3", mode: "DRY_RUN", status: "FAILED", startedAt: new Date("2026-11-30T12:00:00Z"), tallies: [] });
    givenRuns(buildRun(), migration, unreachable);

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary.ogCath).toEqual({ users: 9, subscriptions: 0, asAt: ELEVEN_AM });
  });
});

interface TestRun {
  runId: string;
  mode: string;
  options: Record<string, string>;
  status: string;
  startedAt: Date;
  triggerType: string;
  startedByEmail: string | null;
  tallies: { recordType: string; sourceTotal: number | null; migrated: number; skipped: number; failed: number }[];
}
