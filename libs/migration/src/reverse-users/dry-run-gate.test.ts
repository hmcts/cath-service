import { beforeEach, describe, expect, it, vi } from "vitest";
import { findLatestRun, hasRunStartedSince } from "../run/run-queries.js";
import { checkDryRunGate, DRY_RUN_MAX_AGE_MS } from "./dry-run-gate.js";

vi.mock("../run/run-queries.js", () => ({ findLatestRun: vi.fn(), hasRunStartedSince: vi.fn() }));

const NOW = new Date("2026-12-01T12:00:00Z");
const JANUARY = { scope: "DATE_RANGE" as const, changedFrom: "2001-01-01", changedTo: "2001-01-31" };
const MINUTE = 60_000;

interface TestRun {
  area: string;
  mode: string;
  status: string;
  options: Record<string, unknown>;
  startedAt: Date;
  finishedAt: Date | null;
}

function dryRun(overrides: Partial<TestRun> = {}): TestRun {
  return {
    area: "REVERSE_USERS",
    mode: "DRY_RUN",
    status: "COMPLETED",
    options: JANUARY,
    startedAt: new Date(NOW.getTime() - 10 * MINUTE),
    finishedAt: new Date(NOW.getTime() - 9 * MINUTE),
    ...overrides
  };
}

// Applies the gate's filters the way the queries do, so each test states the runs in the database
function givenRuns(...runs: TestRun[]) {
  const sameJson = (a: unknown, b: unknown) => JSON.stringify(Object.entries(a as object).sort()) === JSON.stringify(Object.entries(b as object).sort());
  vi.mocked(findLatestRun).mockImplementation(async (area, filter) => {
    const matching = runs
      .filter((run) => run.area === area && filter.modes.includes(run.mode))
      .filter((run) => !filter.status || filter.status.includes(run.status))
      .filter((run) => filter.options === undefined || sameJson(run.options, filter.options))
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
    return (matching[0] ?? null) as never;
  });
  vi.mocked(hasRunStartedSince).mockImplementation(async (area, mode, since) =>
    runs.some((run) => run.area === area && run.mode === mode && run.startedAt > since)
  );
}

describe("checkDryRunGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should allow one hour", () => {
    expect(DRY_RUN_MAX_AGE_MS).toBe(60 * MINUTE);
  });

  it.each(["COMPLETED", "COMPLETED_WITH_ERRORS"])("should be ready after a matching %s dry run", async (status) => {
    // Arrange
    const run = dryRun({ status });
    givenRuns(run);

    // Act & Assert
    expect(await checkDryRunGate(JANUARY, NOW)).toEqual({ kind: "ready", dryRun: run });
  });

  it("should match the options regardless of key order", async () => {
    // Arrange
    givenRuns(dryRun({ options: { changedTo: "2001-01-31", scope: "DATE_RANGE", changedFrom: "2001-01-01" } }));

    // Act & Assert
    expect((await checkDryRunGate(JANUARY, NOW)).kind).toBe("ready");
  });

  it.each([
    { name: "no dry run", runs: [] },
    { name: "a dry run of all records", runs: [dryRun({ options: { scope: "ALL" } })] },
    { name: "a different From date", runs: [dryRun({ options: { ...JANUARY, changedFrom: "2001-01-02" } })] },
    { name: "a different To date", runs: [dryRun({ options: { ...JANUARY, changedTo: "2001-01-30" } })] },
    { name: "an in-progress dry run", runs: [dryRun({ status: "IN_PROGRESS", finishedAt: null })] },
    { name: "a failed dry run", runs: [dryRun({ status: "FAILED" })] },
    { name: "a forward users dry run", runs: [dryRun({ area: "USERS" })] }
  ])("should be blocked with NO_MATCHING_DRY_RUN after $name", async ({ runs }) => {
    // Arrange
    givenRuns(...runs);

    // Act & Assert
    expect(await checkDryRunGate(JANUARY, NOW)).toEqual({ kind: "blocked", reason: "NO_MATCHING_DRY_RUN" });
  });

  it("should be blocked with MIGRATION_SINCE once a reverse migration has started after the dry run", async () => {
    // Arrange
    givenRuns(dryRun(), { ...dryRun(), mode: "MIGRATE", options: { scope: "ALL" }, startedAt: new Date(NOW.getTime() - 5 * MINUTE) });

    // Act & Assert
    expect(await checkDryRunGate(JANUARY, NOW)).toEqual({ kind: "blocked", reason: "MIGRATION_SINCE" });
  });

  it("should not be blocked by a forward users migration since", async () => {
    // Arrange
    givenRuns(dryRun(), { ...dryRun(), area: "USERS", mode: "MIGRATE", startedAt: new Date(NOW.getTime() - 5 * MINUTE) });

    // Act & Assert
    expect((await checkDryRunGate(JANUARY, NOW)).kind).toBe("ready");
  });

  it("should check MIGRATION_SINCE before the age", async () => {
    // Arrange
    const old = dryRun({ startedAt: new Date(NOW.getTime() - 120 * MINUTE), finishedAt: new Date(NOW.getTime() - 119 * MINUTE) });
    givenRuns(old, { ...old, mode: "MIGRATE", startedAt: new Date(NOW.getTime() - 100 * MINUTE) });

    // Act & Assert
    expect(await checkDryRunGate(JANUARY, NOW)).toEqual({ kind: "blocked", reason: "MIGRATION_SINCE" });
  });

  it.each([
    { minutes: 61, expected: "blocked" },
    { minutes: 60, expected: "ready" },
    { minutes: 59, expected: "ready" }
  ])("should be $expected when the dry run finished $minutes minutes ago", async ({ minutes, expected }) => {
    // Arrange
    givenRuns(dryRun({ startedAt: new Date(NOW.getTime() - (minutes + 1) * MINUTE), finishedAt: new Date(NOW.getTime() - minutes * MINUTE) }));

    // Act
    const gate = await checkDryRunGate(JANUARY, NOW);

    // Assert
    expect(gate.kind).toBe(expected);
    if (gate.kind === "blocked") expect(gate.reason).toBe("DRY_RUN_TOO_OLD");
  });

  it("should take the latest matching finished dry run", async () => {
    // Arrange
    const latest = dryRun({ startedAt: new Date(NOW.getTime() - 3 * MINUTE), finishedAt: new Date(NOW.getTime() - 2 * MINUTE) });
    givenRuns(dryRun({ startedAt: new Date(NOW.getTime() - 200 * MINUTE), finishedAt: new Date(NOW.getTime() - 199 * MINUTE) }), latest);

    // Act & Assert
    expect(await checkDryRunGate(JANUARY, NOW)).toEqual({ kind: "ready", dryRun: latest });
  });

  it("should query finished reverse dry runs with exactly the pending options", async () => {
    // Arrange
    givenRuns();

    // Act
    await checkDryRunGate(JANUARY, NOW);

    // Assert
    expect(findLatestRun).toHaveBeenCalledWith("REVERSE_USERS", { modes: ["DRY_RUN"], status: ["COMPLETED", "COMPLETED_WITH_ERRORS"], options: JANUARY });
  });
});
