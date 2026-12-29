import { beforeEach, describe, expect, it, vi } from "vitest";
import { findActiveRun, findLatestRun } from "../run/run-queries.js";
import { getReverseUserMigrationSummary } from "./summary.js";

vi.mock("../run/run-queries.js", () => ({ findActiveRun: vi.fn(), findLatestRun: vi.fn() }));

const NINE = new Date("2026-12-01T09:00:00Z");
const TEN = new Date("2026-12-01T10:00:00Z");

interface TestRun {
  area: string;
  mode: string;
  status: string;
  options: { scope: string };
  startedAt: Date;
  startedByEmail: string;
  runId: string;
  tallies: { recordType: string; migrated: number }[];
}

function buildRun(overrides: Partial<TestRun> = {}): TestRun {
  return {
    runId: "run-1",
    area: "REVERSE_USERS",
    mode: "DRY_RUN",
    status: "COMPLETED",
    options: { scope: "ALL" },
    startedAt: NINE,
    startedByEmail: "admin@example.com",
    tallies: [
      { recordType: "USER", migrated: 3 },
      { recordType: "SUBSCRIPTION", migrated: 7 }
    ],
    ...overrides
  };
}

function givenRuns(...runs: TestRun[]) {
  vi.mocked(findLatestRun).mockImplementation(async (area, filter) => {
    const matching = runs
      .filter((run) => run.area === area && filter.modes.includes(run.mode))
      .filter((run) => !filter.status || filter.status.includes(run.status))
      .filter((run) => !filter.scope || run.options.scope === filter.scope)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
    return (matching[0] ?? null) as never;
  });
}

describe("getReverseUserMigrationSummary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findActiveRun).mockResolvedValue(null);
  });

  it("should take missing or different from the latest finished dry run of all records", async () => {
    // Arrange
    givenRuns(buildRun());

    // Act
    const summary = await getReverseUserMigrationSummary();

    // Assert
    expect(summary.missingOrDifferent).toEqual({ users: 3, subscriptions: 7, asAt: NINE, startedByEmail: "admin@example.com" });
    expect(summary.lastMigration).toBeUndefined();
  });

  it.each([
    { name: "a date-range dry run", run: buildRun({ options: { scope: "DATE_RANGE" } }) },
    { name: "an in-progress dry run", run: buildRun({ status: "IN_PROGRESS" }) },
    { name: "a failed dry run", run: buildRun({ status: "FAILED" }) }
  ])("should ignore $name", async ({ run }) => {
    // Arrange
    givenRuns(run);

    // Act & Assert
    expect((await getReverseUserMigrationSummary()).missingOrDifferent).toBeUndefined();
  });

  it("should be out of date once a reverse migration has started after the dry run, and show it as the last one", async () => {
    // Arrange
    givenRuns(buildRun(), buildRun({ runId: "run-2", mode: "MIGRATE", status: "COMPLETED_WITH_ERRORS", startedAt: TEN, options: { scope: "DATE_RANGE" } }));

    // Act
    const summary = await getReverseUserMigrationSummary();

    // Assert
    expect(summary.missingOrDifferent).toBeUndefined();
    expect(summary.lastMigration).toEqual({ runId: "run-2", startedAt: TEN, startedByEmail: "admin@example.com", status: "COMPLETED_WITH_ERRORS" });
    expect(summary.latestRun?.runId).toBe("run-2");
  });

  it("should not be made out of date by a forward users migration", async () => {
    // Arrange
    givenRuns(buildRun(), buildRun({ area: "USERS", mode: "MIGRATE", startedAt: TEN }));

    // Act & Assert
    expect((await getReverseUserMigrationSummary()).missingOrDifferent).toMatchObject({ users: 3 });
  });

  it("should report the run in progress of any area", async () => {
    // Arrange
    givenRuns();
    const activeRun = { runId: "run-9", area: "USERS", mode: "MIGRATE", startedByEmail: "other@example.com", startedAt: TEN };
    vi.mocked(findActiveRun).mockResolvedValue(activeRun);

    // Act & Assert
    expect((await getReverseUserMigrationSummary()).activeRun).toEqual(activeRun);
  });
});
