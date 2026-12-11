import { beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "../locales/en.js";
import { countRunUsers, findRunUsers } from "../run/run-queries.js";
import { findAreaRun } from "../run/run-report.js";
import { checkDryRunGate } from "./dry-run-gate.js";
import { buildReverseUserMigrationWorkbook, countReverseRunUsers, findStartableReverseDryRunOptions } from "./run-page.js";
import { buildReverseUserRunWorkbook } from "./run-workbook.js";
import { isOgCathTargetConfigured } from "./target-factory.js";

vi.mock("../run/run-queries.js", () => ({ countRunUsers: vi.fn(), findRunUsers: vi.fn() }));
vi.mock("../run/run-report.js", () => ({ findAreaRun: vi.fn() }));
vi.mock("./dry-run-gate.js", () => ({ checkDryRunGate: vi.fn() }));
vi.mock("./run-workbook.js", () => ({ buildReverseUserRunWorkbook: vi.fn() }));
vi.mock("./target-factory.js", () => ({ isOgCathTargetConfigured: vi.fn() }));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const NOW = new Date("2026-12-01T12:00:00Z");
const OPTIONS = { scope: "ALL" };

function givenRun(overrides: Record<string, unknown> = {}) {
  vi.mocked(findAreaRun).mockResolvedValue({ runId: RUN_ID, mode: "DRY_RUN", options: OPTIONS, ...overrides } as never);
}

describe("reverse users run page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isOgCathTargetConfigured).mockReturnValue(true);
    vi.mocked(checkDryRunGate).mockResolvedValue({ kind: "ready", dryRun: { runId: RUN_ID } } as never);
  });

  describe("countReverseRunUsers", () => {
    it("should count the users recorded for the run", async () => {
      // Arrange
      vi.mocked(countRunUsers).mockResolvedValue(7);

      // Act
      const result = await countReverseRunUsers(RUN_ID);

      // Assert
      expect(result).toBe(7);
      expect(countRunUsers).toHaveBeenCalledWith(RUN_ID);
    });
  });

  describe("buildReverseUserMigrationWorkbook", () => {
    it("should build the workbook of the run's users, saying whether it is a dry run", async () => {
      // Arrange
      givenRun();
      const users = [{ aiUserId: "ai-1" }];
      vi.mocked(findRunUsers).mockResolvedValue(users as never);
      vi.mocked(buildReverseUserRunWorkbook).mockResolvedValue(Buffer.from("xlsx"));

      // Act
      const result = await buildReverseUserMigrationWorkbook(RUN_ID, en);

      // Assert
      expect(result).toEqual(Buffer.from("xlsx"));
      expect(buildReverseUserRunWorkbook).toHaveBeenCalledWith(users, { isDryRun: true }, en);
    });

    it("should return undefined when the run is not a reverse users run", async () => {
      // Arrange
      vi.mocked(findAreaRun).mockResolvedValue(undefined);

      // Act
      const result = await buildReverseUserMigrationWorkbook(RUN_ID, en);

      // Assert
      expect(result).toBeUndefined();
      expect(findRunUsers).not.toHaveBeenCalled();
    });

    it("should return undefined when the run recorded no users", async () => {
      // Arrange
      givenRun({ mode: "MIGRATE" });
      vi.mocked(findRunUsers).mockResolvedValue([]);

      // Act
      const result = await buildReverseUserMigrationWorkbook(RUN_ID, en);

      // Assert
      expect(result).toBeUndefined();
      expect(buildReverseUserRunWorkbook).not.toHaveBeenCalled();
    });
  });

  describe("findStartableReverseDryRunOptions", () => {
    it("should return the dry run's options when the gate would let this dry run start a migration", async () => {
      // Arrange
      givenRun();

      // Act
      const result = await findStartableReverseDryRunOptions(RUN_ID, NOW);

      // Assert
      expect(result).toEqual(OPTIONS);
      expect(checkDryRunGate).toHaveBeenCalledWith(OPTIONS, NOW);
    });

    it("should return undefined when migration to OG CaTH is not configured", async () => {
      // Arrange
      vi.mocked(isOgCathTargetConfigured).mockReturnValue(false);
      givenRun();

      // Act
      const result = await findStartableReverseDryRunOptions(RUN_ID, NOW);

      // Assert
      expect(result).toBeUndefined();
      expect(findAreaRun).not.toHaveBeenCalled();
    });

    it("should return undefined for a migration run", async () => {
      // Arrange
      givenRun({ mode: "MIGRATE" });

      // Act
      const result = await findStartableReverseDryRunOptions(RUN_ID, NOW);

      // Assert
      expect(result).toBeUndefined();
      expect(checkDryRunGate).not.toHaveBeenCalled();
    });

    it("should return undefined when the run's options cannot be read", async () => {
      // Arrange
      givenRun({ options: { scope: "UNKNOWN" } });

      // Act
      const result = await findStartableReverseDryRunOptions(RUN_ID, NOW);

      // Assert
      expect(result).toBeUndefined();
    });

    it("should return undefined when the gate is blocked", async () => {
      // Arrange
      givenRun();
      vi.mocked(checkDryRunGate).mockResolvedValue({ kind: "blocked", reason: "DRY_RUN_TOO_OLD" });

      // Act
      const result = await findStartableReverseDryRunOptions(RUN_ID, NOW);

      // Assert
      expect(result).toBeUndefined();
    });

    it("should return undefined when a later dry run with the same options is the one the gate would use", async () => {
      // Arrange
      givenRun();
      vi.mocked(checkDryRunGate).mockResolvedValue({ kind: "ready", dryRun: { runId: "a-later-dry-run" } } as never);

      // Act
      const result = await findStartableReverseDryRunOptions(RUN_ID, NOW);

      // Assert
      expect(result).toBeUndefined();
    });
  });
});
