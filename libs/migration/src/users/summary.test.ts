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

const STARTED_AT = new Date("2026-11-30T10:00:00Z");

function buildRun(overrides = {}) {
  return {
    runId: "run-1",
    mode: "MIGRATE",
    status: "COMPLETED",
    startedAt: STARTED_AT,
    startedByEmail: "admin@example.com",
    tallies: [
      { recordType: "USER", sourceTotal: 8, migrated: 6, skipped: 1, failed: 1 },
      { recordType: "SUBSCRIPTION", sourceTotal: 12, migrated: 7, skipped: 3, failed: 2 }
    ],
    ...overrides
  };
}

describe("getUserMigrationSummary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.user.count).mockResolvedValue(40);
    vi.mocked(prisma.subscription.count).mockResolvedValue(90);
    vi.mocked(findActiveRun).mockResolvedValue(null);
  });

  it("should combine live AI CaTH counts with OG CaTH counts from the latest all-users run and the latest check", async () => {
    // Arrange
    const run = buildRun();
    const check = buildRun({ runId: "check-1", mode: "CHECK", startedByEmail: "checker@example.com" });
    vi.mocked(findLatestRun).mockImplementation(async (_area, filter) => {
      if (filter.scope === "ALL") return run as never;
      if (filter.modes.includes("CHECK")) return check as never;
      return run as never;
    });

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary).toEqual({
      aiCath: { users: 40, subscriptions: 90 },
      ogCath: { users: 8, subscriptions: 12, asAt: STARTED_AT },
      newData: { users: 6, subscriptions: 7, asAt: STARTED_AT, checkedByEmail: "checker@example.com" },
      lastMigration: { runId: "run-1", startedAt: STARTED_AT, startedByEmail: "admin@example.com", status: "COMPLETED" },
      latestRun: run,
      activeRun: null
    });
    expect(findLatestRun).toHaveBeenCalledWith("USERS", { modes: ["MIGRATE", "DRY_RUN", "CHECK"], scope: "ALL", hasSourceTotals: true });
    expect(findLatestRun).toHaveBeenCalledWith("USERS", { modes: ["CHECK"], status: ["COMPLETED"] });
  });

  it("should leave the OG CaTH figures out when nothing has run yet", async () => {
    // Arrange
    vi.mocked(findLatestRun).mockResolvedValue(null);

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary).toEqual({
      aiCath: { users: 40, subscriptions: 90 },
      ogCath: undefined,
      newData: undefined,
      lastMigration: undefined,
      latestRun: undefined,
      activeRun: null
    });
  });

  it("should count a tally with no source total as zero", async () => {
    // Arrange
    vi.mocked(findLatestRun).mockResolvedValue(buildRun({ tallies: [] }) as never);

    // Act
    const summary = await getUserMigrationSummary();

    // Assert
    expect(summary.ogCath).toEqual({ users: 0, subscriptions: 0, asAt: STARTED_AT });
  });
});
