import {
  findRecentAreaRuns,
  getReverseUserMigrationSummary,
  isOgCathTargetConfigured,
  type ReverseUserMigrationSummary,
  recoverStaleRuns,
  startReverseUserMigration
} from "@hmcts/migration";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET, POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@hmcts/migration")>()),
  findRecentAreaRuns: vi.fn(),
  getReverseUserMigrationSummary: vi.fn(),
  isOgCathTargetConfigured: vi.fn(),
  recoverStaleRuns: vi.fn(),
  startReverseUserMigration: vi.fn()
}));

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: { MIGRATE_REVERSE_USERS: "Reverse migrate users", MIGRATE_REVERSE_USERS_DRY_RUN: "Reverse migrate users dry run" }
}));

const TEMPLATE = "migration-reverse-users/index";
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const STARTED_AT = new Date("2026-12-01T10:00:00Z");
const ADMIN = { id: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };
const EMPTY_SUMMARY: ReverseUserMigrationSummary = { activeRun: null };
const JANUARY = {
  scope: "DATE_RANGE",
  "changedFrom-day": "1",
  "changedFrom-month": "1",
  "changedFrom-year": "2001",
  "changedTo-day": "31",
  "changedTo-month": "1",
  "changedTo-year": "2001"
};

function buildRun(overrides = {}) {
  return {
    runId: RUN_ID,
    area: "REVERSE_USERS",
    mode: "DRY_RUN",
    options: { scope: "ALL" },
    status: "COMPLETED_WITH_ERRORS",
    failureReason: null,
    startedAt: STARTED_AT,
    finishedAt: STARTED_AT,
    startedByEmail: "admin@example.com",
    tallies: [
      { recordType: "USER", sourceTotal: 5, migrated: 2, skipped: 3, failed: 0 },
      { recordType: "SUBSCRIPTION", sourceTotal: 9, migrated: 4, skipped: 4, failed: 1 }
    ],
    skips: [],
    ...overrides
  };
}

describe("migration-reverse-users page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];
  const postHandler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {}, query: {}, session: {} as Request["session"], user: ADMIN as Request["user"] };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(isOgCathTargetConfigured).mockReturnValue(true);
    vi.mocked(getReverseUserMigrationSummary).mockResolvedValue(EMPTY_SUMMARY);
    vi.mocked(findRecentAreaRuns).mockResolvedValue([]);
  });

  function rendered() {
    return vi.mocked(res.render!).mock.calls[0][1] as Record<string, any>;
  }

  it("should require the system admin role on GET and POST", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
    expect(POST).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  describe("GET", () => {
    it("should recover stale runs before rendering the summary, form and reverse users history", async () => {
      // Arrange
      vi.mocked(findRecentAreaRuns).mockResolvedValue([buildRun()] as never);

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(vi.mocked(recoverStaleRuns).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(getReverseUserMigrationSummary).mock.invocationCallOrder[0]);
      expect(findRecentAreaRuns).toHaveBeenCalledWith(expect.objectContaining({ code: "REVERSE_USERS" }));
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ pageTitle: en.pageTitle, isConfigured: true, lngParam: "" }));
      expect(rendered().history).toEqual([
        expect.objectContaining({
          runId: RUN_ID,
          optionsText: "All records",
          usersCounts: ["2 would migrate", "3 skipped", "0 would fail"],
          href: `/migration-reverse-users-run/${RUN_ID}`
        })
      ]);
      expect(rendered().scopeLabels).toEqual({ ALL: "All records", DATE_RANGE: "Records created or changed between dates" });
    });

    it("should ask for a dry run of all records when there is no up-to-date figure", async () => {
      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().summaryRows).toEqual([
        { key: { text: en.summary.missingOrDifferent }, value: { text: en.summary.needsDryRun } },
        { key: { text: en.summary.lastReverseMigration }, value: { text: en.summary.noRunsYet } }
      ]);
      expect(rendered().latestRunBanner).toBeUndefined();
      expect(rendered().activeRun).toBeUndefined();
    });

    it("should show the latest all-records dry run's figure and the last reverse migration", async () => {
      // Arrange
      vi.mocked(getReverseUserMigrationSummary).mockResolvedValue({
        missingOrDifferent: { users: 2, subscriptions: 4, asAt: STARTED_AT, startedByEmail: "dry@example.com" },
        lastMigration: { runId: RUN_ID, startedAt: STARTED_AT, startedByEmail: "a@example.com", status: "COMPLETED" },
        activeRun: null
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().summaryRows.map((row: any) => row.value.text)).toEqual([
        "2 users and 4 subscriptions, from the dry run of all records at 1 December 2026 at 10:00 by dry@example.com",
        "1 December 2026 at 10:00 by a@example.com (Completed)"
      ]);
    });

    it("should show the banner for a latest run that needs attention", async () => {
      // Arrange
      vi.mocked(getReverseUserMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        latestRun: buildRun({ mode: "MIGRATE", status: "FAILED", failureReason: "SOURCE_UNAUTHORISED" }) as never
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().latestRunBanner).toEqual({
        title: en.latestRunProblem,
        text: "The run started at 1 December 2026 at 10:00 finished as failed. OG CaTH could not be reached: not authorised",
        href: `/migration-reverse-users-run/${RUN_ID}`
      });
    });

    it.each([
      { area: "USERS", text: "A migration of users is already in progress", href: `/migration-users-run/${RUN_ID}` },
      { area: "REVERSE_USERS", text: "A migration of users back to OG CaTH is already in progress", href: `/migration-reverse-users-run/${RUN_ID}` }
    ])("should describe and link a $area run in progress", async ({ area, text, href }) => {
      // Arrange
      vi.mocked(getReverseUserMigrationSummary).mockResolvedValue({
        activeRun: { runId: RUN_ID, area, mode: "MIGRATE", startedByEmail: "other@example.com", startedAt: STARTED_AT }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().activeRun).toEqual({ text: `${text}, started by other@example.com at 1 December 2026 at 10:00.`, href });
    });

    it("should render Welsh content and keep the language on links", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(findRecentAreaRuns).mockResolvedValue([buildRun()] as never);

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered()).toEqual(expect.objectContaining({ pageTitle: cy.pageTitle, lngParam: "?lng=cy" }));
      expect(rendered().history[0].href).toBe(`/migration-reverse-users-run/${RUN_ID}?lng=cy`);
    });
  });

  describe("POST", () => {
    it("should re-render with linked errors and keep the input when the options are invalid", async () => {
      // Arrange
      req.body = { ...JANUARY, "changedFrom-day": "2", "changedTo-day": "1" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startReverseUserMigration).not.toHaveBeenCalled();
      expect(rendered().errors).toEqual([{ text: en.validation.fromAfterTo, href: "#changedFrom-day" }]);
      expect(rendered().fieldErrors.changedFrom).toEqual({ text: en.validation.fromAfterTo, highlight: ["day", "month", "year"] });
      expect(rendered().data).toEqual(req.body);
      expect(req.auditMetadata).toEqual({ action: "Reverse migrate users dry run" });
    });

    it("should ask for a scope when none is chosen", async () => {
      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().errors).toEqual([{ text: en.validation.scopeRequired, href: "#scope" }]);
    });

    it("should start a dry run, audit it and redirect to the run (PRG)", async () => {
      // Arrange
      req.body = { action: "dryRun", ...JANUARY };
      vi.mocked(startReverseUserMigration).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startReverseUserMigration).toHaveBeenCalledWith({
        mode: "DRY_RUN",
        options: { scope: "DATE_RANGE", changedFrom: "2001-01-01", changedTo: "2001-01-31" },
        actor: { userId: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" }
      });
      expect(req.auditMetadata).toEqual({
        shouldLog: true,
        action: "Reverse migrate users dry run",
        entityInfo: `Run ID: ${RUN_ID}; Mode: DRY_RUN; Scope: DATE_RANGE; Changed from: 2001-01-01; Changed to: 2001-01-31`
      });
      expect(res.redirect).toHaveBeenCalledWith(`/migration-reverse-users-run/${RUN_ID}`);
    });

    it("should treat a form submitted with Enter, without a button value, as a dry run", async () => {
      // Arrange
      req.body = { scope: "ALL" };
      vi.mocked(startReverseUserMigration).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startReverseUserMigration).toHaveBeenCalledWith(expect.objectContaining({ mode: "DRY_RUN" }));
    });

    it("should redirect back with no audit entry when a run is already in progress", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      req.body = { action: "dryRun", scope: "ALL" };
      vi.mocked(startReverseUserMigration).mockResolvedValue({ kind: "already-running", activeRun: null });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith("/migration-reverse-users?lng=cy");
    });

    it("should hold the options in the session and go to the confirm page to start, starting nothing", async () => {
      // Arrange
      req.body = { action: "start", scope: "ALL" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startReverseUserMigration).not.toHaveBeenCalled();
      expect(req.session?.migrationReverseUsers).toEqual({ pendingOptions: { scope: "ALL" } });
      expect(res.redirect).toHaveBeenCalledWith("/migration-reverse-users-confirm");
    });

    it("should render the not configured page, start nothing and audit nothing when the target is not configured", async () => {
      // Arrange
      vi.mocked(isOgCathTargetConfigured).mockReturnValue(false);
      req.body = { action: "dryRun", scope: "ALL" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startReverseUserMigration).not.toHaveBeenCalled();
      expect(rendered()).toEqual(
        expect.objectContaining({ isConfigured: false, notConfiguredText: "Migration to OG CaTH is not configured in this environment." })
      );
      expect(req.auditMetadata).toEqual({ shouldLog: false });
    });
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    for (const key of ["summary", "historyLabels", "validation", "dateParts"] as const) {
      expect(Object.keys(en[key]).sort()).toEqual(Object.keys(cy[key]).sort());
    }
  });
});
