import { withMigrationLock } from "@hmcts/migration";
import { fetchOgLocationsCsv } from "@hmcts/pip-api-client";
import { prisma } from "@hmcts/postgres-prisma";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyMigrationPlan } from "./apply/apply-migration.js";
import { buildComparisonWorkbook } from "./excel/comparison-workbook.js";
import { getLocationMigrationOverview, getUsableDryRun, runDryRun, runMigration } from "./location-migration-service.js";
import { loadAiLocations, loadDependents, loadTaxonomy } from "./plan/ai-location-queries.js";
import type { MigrationPlan } from "./plan/migration-plan.js";
import { completeRun, createRun, failRun, getLatestRun, listRuns, markStaleRuns, type RunSummary, saveRunExcel } from "./run/run-queries.js";

vi.mock("@hmcts/migration", () => ({
  RUN_MODE: { MIGRATE: "MIGRATE" },
  RUN_STATUS: { COMPLETED: "COMPLETED", FAILED: "FAILED" },
  toRunActor: (user: { id: string; email: string; role?: string; provenance?: string }) => ({
    userId: user.id,
    email: user.email,
    role: user.role ?? "SYSTEM_ADMIN",
    provenance: user.provenance ?? "SSO"
  }),
  withMigrationLock: vi.fn()
}));
vi.mock("@hmcts/pip-api-client", () => ({ fetchOgLocationsCsv: vi.fn() }));
vi.mock("@hmcts/postgres-prisma", () => ({ prisma: { $transaction: vi.fn(), location: { count: vi.fn() } } }));
vi.mock("./plan/ai-location-queries.js", () => ({ loadAiLocations: vi.fn(), loadDependents: vi.fn(), loadTaxonomy: vi.fn() }));
vi.mock("./excel/comparison-workbook.js", () => ({ buildComparisonWorkbook: vi.fn() }));
vi.mock("./apply/apply-migration.js", () => ({ applyMigrationPlan: vi.fn() }));
vi.mock("./run/run-queries.js", async (importOriginal) => ({
  RUN_STATUS: (await importOriginal<typeof import("./run/run-queries.js")>()).RUN_STATUS,
  completeRun: vi.fn(),
  createRun: vi.fn(),
  failRun: vi.fn(),
  getLatestRun: vi.fn(),
  listRuns: vi.fn(),
  markStaleRuns: vi.fn(),
  saveRunExcel: vi.fn()
}));

const ACTOR = { userId: "user-1", email: "admin@example.com" };
const RUN_ID = "run-1";
const DRY_RUN_ID = "dry-1";
const EXCEL = Buffer.from("xlsx");
const SECRET_VALUE = "Secret Court Name";
const OG_CSV_HEADER =
  '"P&I ID","COURT DESC","REGION","JURISDICTION","JURISDICTION TYPE","PROVENANCE","PROVENANCE LOCATION ID","PROVENANCE LOCATION TYPE","WELSH COURT DESC","WELSH REGION","WELSH JURISDICTION","WELSH JURISDICTION TYPE","EMAIL","CONTACT NO"\n';
// One row per reference: court 1 has two
const OG_CSV = [
  OG_CSV_HEADER,
  '"1","Court A","London","Civil","Civil Court","SNL","101","venue","Llys A","Llundain","Sifil","Llys Sifil","",""\n',
  '"1","Court A","London","Civil","Civil Court","CP_CATH","B01AA00","venue","Llys A","Llundain","Sifil","Llys Sifil","",""\n'
].join("");
const TAXONOMY = { regions: [{ id: 1, name: "London" }], subJurisdictions: [{ id: 1, name: "Civil Court", jurisdictionName: "Civil" }] };
const DEPENDENTS = { artefacts: new Map(), archivedArtefacts: new Map(), subscriptions: new Map(), locationMetadata: new Set<number>() };
const COUNTS = { ogLocations: 1, aiLocations: 0, added: 1, changed: 0, idChanged: 0, removed: 0, unchanged: 0, notRemoved: 0 };

function usableDryRun(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    id: DRY_RUN_ID,
    isDryRun: true,
    status: "COMPLETED",
    startedAt: new Date(),
    completedAt: new Date(),
    startedByEmail: "admin@example.com",
    dryRunId: null,
    failureReason: null,
    counts: COUNTS,
    blockingIssueCount: 0,
    movedRecords: null,
    notRemoved: [],
    planHash: "hash-1",
    hasExcel: true,
    ...overrides
  };
}

describe("location-migration-service", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(createRun).mockResolvedValue({ kind: "created", runId: RUN_ID });
    vi.mocked(fetchOgLocationsCsv).mockResolvedValue({ kind: "ok", body: OG_CSV });
    vi.mocked(loadTaxonomy).mockResolvedValue(TAXONOMY);
    vi.mocked(loadAiLocations).mockResolvedValue([]);
    vi.mocked(loadDependents).mockResolvedValue(DEPENDENTS);
    vi.mocked(buildComparisonWorkbook).mockResolvedValue(EXCEL);
    vi.mocked(getLatestRun).mockResolvedValue(usableDryRun());
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  describe("runDryRun", () => {
    it("should compare OG with AI, store the plan and Excel file, and write no locations", async () => {
      // Act
      const result = await runDryRun(ACTOR);

      // Assert
      expect(result).toEqual({ kind: "completed", runId: RUN_ID, isDryRun: true, counts: COUNTS, blockingIssueCount: 0 });
      expect(vi.mocked(markStaleRuns).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(createRun).mock.invocationCallOrder[0]);
      expect(createRun).toHaveBeenCalledWith({ isDryRun: true, actor: ACTOR });
      expect(loadAiLocations).toHaveBeenCalledWith(prisma);
      expect(completeRun).toHaveBeenCalledWith(RUN_ID, expect.objectContaining({ counts: expect.objectContaining({ added: 1 }) }), EXCEL);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(applyMigrationPlan).not.toHaveBeenCalled();
    });

    it("should put every OG reference of a location into the plan when the CSV has a row for each", async () => {
      // Act
      await runDryRun(ACTOR);

      // Assert
      const plan = vi.mocked(completeRun).mock.calls[0][1] as MigrationPlan;
      expect(plan.blockingIssues).toEqual([]);
      expect(plan.writes).toEqual([
        expect.objectContaining({
          locationId: 1,
          locationType: "VENUE",
          references: [
            { provenance: "SNL", provenanceLocationId: "101", provenanceLocationType: "VENUE" },
            { provenance: "CP_CATH", provenanceLocationId: "B01AA00", provenanceLocationType: "VENUE" }
          ]
        })
      ]);
      expect(applyMigrationPlan).not.toHaveBeenCalled();
    });

    it("should report blocking issues on a completed dry run", async () => {
      // Arrange
      vi.mocked(fetchOgLocationsCsv).mockResolvedValue({ kind: "ok", body: OG_CSV_HEADER });

      // Act
      const result = await runDryRun(ACTOR);

      // Assert
      expect(result).toMatchObject({ kind: "completed", blockingIssueCount: 1 });
    });

    it("should reject a run while another is in progress without contacting OG", async () => {
      // Arrange
      vi.mocked(createRun).mockResolvedValue({ kind: "already-running" });

      // Act
      const result = await runDryRun(ACTOR);

      // Assert
      expect(result).toEqual({ kind: "rejected", reason: "already-running" });
      expect(fetchOgLocationsCsv).not.toHaveBeenCalled();
    });

    it.each([
      [{ kind: "not-configured" as const }, "not-configured"],
      [{ kind: "token-failure" as const }, "token-failure"],
      [{ kind: "http-status" as const, status: 500 }, "http-error"],
      [{ kind: "timeout" as const }, "timeout"],
      [{ kind: "network-error" as const }, "unreachable"],
      [{ kind: "invalid-body" as const }, "invalid-payload"]
    ])("should fail the run when the OG fetch returns %j", async (fetched, reason) => {
      // Arrange
      vi.mocked(fetchOgLocationsCsv).mockResolvedValue(fetched);

      // Act
      const result = await runDryRun(ACTOR);

      // Assert
      expect(result).toEqual({ kind: "failed", runId: RUN_ID, isDryRun: true, reason, counts: null });
      expect(failRun).toHaveBeenCalledWith(RUN_ID, reason);
      expect(completeRun).not.toHaveBeenCalled();
    });

    it("should fail with invalid-payload when the OG CSV has a bad row, logging the row and column but not the value", async () => {
      // Arrange
      vi.mocked(fetchOgLocationsCsv).mockResolvedValue({ kind: "ok", body: `${OG_CSV}"${SECRET_VALUE}","Court B","","","","","","","","","","","",""\n` });

      // Act
      const result = await runDryRun(ACTOR);

      // Assert
      expect(result).toMatchObject({ kind: "failed", reason: "invalid-payload" });
      const logged = consoleErrorSpy.mock.calls.flat().join(" ");
      expect(logged).toContain("data row 3: P&I ID is not an integer");
      expect(logged).not.toContain(SECRET_VALUE);
    });

    it("should fail with unexpected-error when building the plan throws, logging no message text", async () => {
      // Arrange
      vi.mocked(loadAiLocations).mockRejectedValue(new Error(SECRET_VALUE));

      // Act
      const result = await runDryRun(ACTOR);

      // Assert
      expect(result).toMatchObject({ kind: "failed", reason: "unexpected-error" });
      expect(failRun).toHaveBeenCalledWith(RUN_ID, "unexpected-error");
      expect(consoleErrorSpy.mock.calls.flat().join(" ")).not.toContain(SECRET_VALUE);
    });

    it("should fail with invalid-payload when OG returns an empty body", async () => {
      // Arrange
      vi.mocked(fetchOgLocationsCsv).mockResolvedValue({ kind: "ok", body: "" });

      // Act
      const result = await runDryRun(ACTOR);

      // Assert
      expect(result).toMatchObject({ kind: "failed", reason: "invalid-payload" });
      expect(completeRun).not.toHaveBeenCalled();
    });
  });

  describe("runMigration", () => {
    beforeEach(() => {
      vi.mocked(withMigrationLock).mockImplementation(async (_run, work) => ({ kind: "acquired", runId: "lock-1", value: (await work()).value }));
      vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => callback("tx"));
      vi.mocked(applyMigrationPlan).mockResolvedValue({
        kind: "applied",
        plan: { counts: { ...COUNTS, skippedTest: 0 }, blockingIssues: [] } as unknown as MigrationPlan,
        taxonomy: TAXONOMY
      });
    });

    it("should apply the plan in one serializable transaction against the confirmed hash and complete the run", async () => {
      // Act
      const result = await runMigration(ACTOR, DRY_RUN_ID);

      // Assert
      expect(result).toEqual({ kind: "completed", runId: RUN_ID, isDryRun: false, counts: COUNTS, blockingIssueCount: 0 });
      expect(createRun).toHaveBeenCalledWith({ isDryRun: false, actor: ACTOR, dryRunId: DRY_RUN_ID });
      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 60_000, maxWait: 10_000, isolationLevel: "Serializable" });
      expect(applyMigrationPlan).toHaveBeenCalledWith("tx", {
        ogLocations: [
          expect.objectContaining({ locationId: 1, locationReferenceList: [expect.objectContaining({ provenance: "SNL" })] }),
          expect.objectContaining({ locationId: 1, locationReferenceList: [expect.objectContaining({ provenance: "CP_CATH" })] })
        ],
        expectedPlanHash: "hash-1"
      });
      expect(completeRun).toHaveBeenCalledWith(RUN_ID, expect.anything(), null, "tx");
      expect(saveRunExcel).toHaveBeenCalledWith(RUN_ID, EXCEL);
      expect(failRun).not.toHaveBeenCalled();
    });

    it.each([
      ["is not the latest run", usableDryRun({ id: "other" })],
      ["failed", usableDryRun({ status: "FAILED" })],
      ["has blocking issues", usableDryRun({ blockingIssueCount: 2 })],
      ["is a migration", usableDryRun({ isDryRun: false })],
      ["does not exist", null]
    ])("should reject a dry run that %s as stale without starting a run", async (_label, latest) => {
      // Arrange
      vi.mocked(getLatestRun).mockResolvedValue(latest);

      // Act
      const result = await runMigration(ACTOR, DRY_RUN_ID);

      // Assert
      expect(result).toEqual({ kind: "rejected", reason: "stale-dry-run" });
      expect(createRun).not.toHaveBeenCalled();
      expect(withMigrationLock).not.toHaveBeenCalled();
    });

    it("should hold the shared migration lock for the Locations area while the migration runs", async () => {
      // Act
      await runMigration({ ...ACTOR, role: "SYSTEM_ADMIN", provenance: "SSO" }, DRY_RUN_ID);

      // Assert
      expect(withMigrationLock).toHaveBeenCalledWith(
        {
          area: "LOCATIONS",
          mode: "MIGRATE",
          options: { dryRunId: DRY_RUN_ID },
          recordTypes: [],
          actor: { userId: ACTOR.userId, email: ACTOR.email, role: "SYSTEM_ADMIN", provenance: "SSO" }
        },
        expect.any(Function)
      );
    });

    it("should reject a migration without touching locations while a Users or Publications run holds the lock", async () => {
      // Arrange
      vi.mocked(withMigrationLock).mockResolvedValue({ kind: "already-running", activeRun: null });

      // Act
      const result = await runMigration(ACTOR, DRY_RUN_ID);

      // Assert
      expect(result).toEqual({ kind: "rejected", reason: "already-running" });
      expect(createRun).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each([
      ["completed", undefined, { status: "COMPLETED" }],
      ["failed", { kind: "timeout" } as const, { status: "FAILED", failureReason: "timeout" }]
    ])("should release the shared lock as %s with the outcome of the migration", async (_label, fetchResult, lockOutcome) => {
      // Arrange
      if (fetchResult) vi.mocked(fetchOgLocationsCsv).mockResolvedValue(fetchResult);
      let recorded: unknown;
      vi.mocked(withMigrationLock).mockImplementation(async (_run, work) => {
        const result = await work();
        recorded = result.outcome;
        return { kind: "acquired", runId: "lock-1", value: result.value };
      });

      // Act
      await runMigration(ACTOR, DRY_RUN_ID);

      // Assert
      expect(recorded).toEqual(lockOutcome);
    });

    it("should reject a migration while another location run is in progress", async () => {
      // Arrange
      vi.mocked(createRun).mockResolvedValue({ kind: "already-running" });

      // Act & Assert
      expect(await runMigration(ACTOR, DRY_RUN_ID)).toEqual({ kind: "rejected", reason: "already-running" });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("should fail the run and touch nothing when OG cannot be fetched", async () => {
      // Arrange
      vi.mocked(fetchOgLocationsCsv).mockResolvedValue({ kind: "timeout" });

      // Act
      const result = await runMigration(ACTOR, DRY_RUN_ID);

      // Assert
      expect(result).toMatchObject({ kind: "failed", reason: "timeout" });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each([
      ["plan-changed", "plan-changed"],
      ["blocked", "blocked"]
    ] as const)("should fail with %s and keep the Excel file of the rebuilt plan", async (kind, reason) => {
      // Arrange
      vi.mocked(applyMigrationPlan).mockResolvedValue({
        kind,
        plan: { counts: { ...COUNTS, skippedTest: 0 }, blockingIssues: [] } as unknown as MigrationPlan,
        taxonomy: TAXONOMY
      });

      // Act
      const result = await runMigration(ACTOR, DRY_RUN_ID);

      // Assert
      expect(result).toEqual({ kind: "failed", runId: RUN_ID, isDryRun: false, reason, counts: COUNTS });
      expect(failRun).toHaveBeenCalledWith(RUN_ID, reason, { plan: expect.anything(), excelFile: EXCEL });
      expect(completeRun).not.toHaveBeenCalled();
    });

    it("should fail with transaction-failed when the transaction throws, logging the run and error code only", async () => {
      // Arrange
      vi.mocked(prisma.$transaction).mockRejectedValue(Object.assign(new Error(SECRET_VALUE), { code: "P2002" }));

      // Act
      const result = await runMigration(ACTOR, DRY_RUN_ID);

      // Assert
      expect(result).toEqual({ kind: "failed", runId: RUN_ID, isDryRun: false, reason: "transaction-failed", counts: null });
      expect(failRun).toHaveBeenCalledWith(RUN_ID, "transaction-failed");
      const logged = consoleErrorSpy.mock.calls.flat().join(" ");
      expect(logged).toContain(`run=${RUN_ID}`);
      expect(logged).toContain("code=P2002");
      expect(logged).not.toContain(SECRET_VALUE);
    });

    it("should still complete a committed migration when the Excel file cannot be built", async () => {
      // Arrange
      vi.mocked(buildComparisonWorkbook).mockRejectedValue(new Error("boom"));

      // Act
      const result = await runMigration(ACTOR, DRY_RUN_ID);

      // Assert
      expect(result).toMatchObject({ kind: "completed" });
      expect(completeRun).toHaveBeenCalledWith(RUN_ID, expect.anything(), null, "tx");
      expect(saveRunExcel).not.toHaveBeenCalled();
      expect(failRun).not.toHaveBeenCalled();
    });

    it("should still complete a committed migration when the Excel file cannot be saved", async () => {
      // Arrange
      vi.mocked(saveRunExcel).mockRejectedValueOnce(Object.assign(new Error(SECRET_VALUE), { code: "P1001" }));

      // Act
      const result = await runMigration(ACTOR, DRY_RUN_ID);

      // Assert
      expect(result).toMatchObject({ kind: "completed" });
      expect(failRun).not.toHaveBeenCalled();
      const logged = consoleErrorSpy.mock.calls.flat().join(" ");
      expect(logged).toContain("stage=excel-save");
      expect(logged).not.toContain(SECRET_VALUE);
    });

    it("should roll the migration back and fail with transaction-failed when the run cannot be completed", async () => {
      // Arrange
      vi.mocked(completeRun).mockRejectedValueOnce(new Error("boom"));

      // Act
      const result = await runMigration(ACTOR, DRY_RUN_ID);

      // Assert
      expect(result).toMatchObject({ kind: "failed", reason: "transaction-failed" });
      expect(failRun).toHaveBeenCalledWith(RUN_ID, "transaction-failed");
      expect(saveRunExcel).not.toHaveBeenCalled();
    });
  });

  describe("getUsableDryRun", () => {
    it("should return the latest run when it is a completed dry run with no blocking issues", async () => {
      // Act & Assert
      expect(await getUsableDryRun(DRY_RUN_ID)).toMatchObject({ id: DRY_RUN_ID });
      expect(await getUsableDryRun("other")).toBeNull();
    });
  });

  describe("getLocationMigrationOverview", () => {
    it("should return the live AI location count, the run history and the latest run", async () => {
      // Arrange
      const runs = [usableDryRun(), usableDryRun({ id: "older" })];
      vi.mocked(listRuns).mockResolvedValue(runs);
      vi.mocked(prisma.location.count).mockResolvedValue(42);

      // Act
      const result = await getLocationMigrationOverview();

      // Assert
      expect(result).toEqual({ aiLocationCount: 42, runs, latestRun: runs[0] });
    });

    it("should return no latest run when there are none", async () => {
      // Arrange
      vi.mocked(listRuns).mockResolvedValue([]);
      vi.mocked(prisma.location.count).mockResolvedValue(0);

      // Act & Assert
      expect((await getLocationMigrationOverview()).latestRun).toBeNull();
    });
  });
});
