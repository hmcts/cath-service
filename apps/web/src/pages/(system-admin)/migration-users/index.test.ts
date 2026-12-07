import { findRecentUserRuns, getUserMigrationSummary, isUserSourceConfigured, migrationCy, recoverStaleRuns, startUserMigration } from "@hmcts/migration";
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
  findRecentUserRuns: vi.fn(),
  getUserMigrationSummary: vi.fn(),
  isUserSourceConfigured: vi.fn(),
  recoverStaleRuns: vi.fn(),
  startUserMigration: vi.fn()
}));

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: { MIGRATE_USERS: "Migrate users", MIGRATE_USERS_DRY_RUN: "Migrate users dry run" },
  validateEmail: (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}));

const TEMPLATE = "migration-users/index";
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const STARTED_AT = new Date("2026-11-30T10:00:00Z");
const ADMIN = { id: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };

function buildRun(overrides = {}) {
  return {
    runId: RUN_ID,
    area: "USERS",
    mode: "DRY_RUN",
    options: { scope: "ALL" },
    status: "COMPLETED_WITH_ERRORS",
    failureReason: null,
    startedAt: STARTED_AT,
    finishedAt: STARTED_AT,
    triggerType: "MANUAL",
    startedByEmail: "admin@example.com",
    tallies: [
      { recordType: "USER", sourceTotal: 8, migrated: 6, skipped: 1, failed: 1 },
      { recordType: "SUBSCRIPTION", sourceTotal: 12, migrated: 7, skipped: 3, failed: 2 }
    ],
    skips: [],
    ...overrides
  };
}

const EMPTY_SUMMARY = { aiCath: { users: 40, subscriptions: 90 }, activeRun: null };

describe("migration-users page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];
  const postHandler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {}, query: {}, session: {} as Request["session"], user: ADMIN as Request["user"] };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(isUserSourceConfigured).mockReturnValue(true);
    vi.mocked(getUserMigrationSummary).mockResolvedValue(EMPTY_SUMMARY);
    vi.mocked(findRecentUserRuns).mockResolvedValue([]);
  });

  function rendered() {
    return vi.mocked(res.render!).mock.calls[0][1] as Record<string, any>;
  }

  it("should require the system admin role on GET and POST", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
    expect(POST).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  describe("GET", () => {
    it("should recover stale runs before rendering the summary, form and history", async () => {
      // Arrange
      vi.mocked(findRecentUserRuns).mockResolvedValue([buildRun()] as never);

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(recoverStaleRuns).toHaveBeenCalled();
      expect(vi.mocked(recoverStaleRuns).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(getUserMigrationSummary).mock.invocationCallOrder[0]);
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ pageTitle: en.pageTitle, isConfigured: true, lngParam: "" }));
      expect(rendered().history).toEqual([
        expect.objectContaining({
          runId: RUN_ID,
          isDryRun: true,
          usersCounts: ["6 would migrate", "1 skipped", "1 would fail"],
          subscriptionsCounts: ["7 would migrate", "3 skipped", "2 would fail"],
          href: `/migration-users-run/${RUN_ID}`
        })
      ]);
    });

    it("should show placeholder summary values when nothing has run", async () => {
      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().summaryRows.map((row: any) => row.value.text)).toEqual([
        en.summary.notCountedYet,
        en.summary.notCountedYet,
        "40",
        "90",
        en.summary.newDataNeedsDryRun,
        en.summary.noMigrationsYet
      ]);
      expect(rendered().latestRunBanner).toBeUndefined();
      expect(rendered().activeRun).toBeUndefined();
    });

    it("should show OG CaTH counts, what the all-users dry run would migrate and the last migration with when and who", async () => {
      // Arrange
      vi.mocked(getUserMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        ogCath: { users: 8, subscriptions: 12, asAt: STARTED_AT },
        wouldMigrate: { users: 6, subscriptions: 7, asAt: STARTED_AT, startedByEmail: "dry-runner@example.com" },
        lastMigration: {
          runId: RUN_ID,
          startedAt: new Date("2026-11-29T09:00:00Z"),
          triggerType: "MANUAL",
          startedByEmail: "admin@example.com",
          status: "COMPLETED"
        }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().summaryRows.map((row: any) => [row.key.text, row.value.text])).toEqual([
        [en.summary.ogUsers, "8 (as at 30 November 2026 at 10:00)"],
        [en.summary.ogSubscriptions, "12 (as at 30 November 2026 at 10:00)"],
        [en.summary.aiUsers, "40"],
        [en.summary.aiSubscriptions, "90"],
        [
          en.summary.newData,
          "6 users and 7 subscriptions would be migrated, from the dry run of all users at 30 November 2026 at 10:00 by dry-runner@example.com"
        ],
        [en.summary.lastMigration, "29 November 2026 at 09:00 by admin@example.com (Completed)"]
      ]);
    });

    it("should use the singular for one user and one subscription", async () => {
      // Arrange
      vi.mocked(getUserMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        wouldMigrate: { users: 1, subscriptions: 1, asAt: STARTED_AT, startedByEmail: "dry-runner@example.com" }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().summaryRows[4].value.text).toBe(
        "1 user and 1 subscription would be migrated, from the dry run of all users at 30 November 2026 at 10:00 by dry-runner@example.com"
      );
    });

    it("should ask for a dry run of all users when there is no up-to-date dry run figure, even after a migration", async () => {
      // Arrange
      vi.mocked(getUserMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        lastMigration: { runId: RUN_ID, startedAt: STARTED_AT, triggerType: "MANUAL", startedByEmail: "admin@example.com", status: "COMPLETED" }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().summaryRows[4]).toEqual({
        key: { text: en.summary.newData },
        value: { text: "Run a dry run of all users to see what would be migrated" }
      });
    });

    it("should show the would-migrate figure in Welsh", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(getUserMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        wouldMigrate: { users: 6, subscriptions: 7, asAt: STARTED_AT, startedByEmail: "dry-runner@example.com" }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().summaryRows[4]).toEqual({
        key: { text: cy.summary.newData },
        value: { text: cy.summary.newDataFromDryRun(6, 7, migrationCy.formatDateTime(STARTED_AT), "dry-runner@example.com") }
      });
    });

    it("should alert on the latest run when it failed or completed with errors", async () => {
      // Arrange
      vi.mocked(getUserMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        latestRun: buildRun({ status: "FAILED", failureReason: "THRESHOLD_EXCEEDED" }) as never
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().latestRunBanner).toEqual({
        title: en.latestRunProblem,
        text: "The run started at 30 November 2026 at 10:00 finished as failed. Stopped: too many failures",
        href: `/migration-users-run/${RUN_ID}`
      });
    });

    it("should not alert on a latest run that completed", async () => {
      // Arrange
      vi.mocked(getUserMigrationSummary).mockResolvedValue({ ...EMPTY_SUMMARY, latestRun: buildRun({ status: "COMPLETED" }) as never });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().latestRunBanner).toBeUndefined();
    });

    it("should describe a run in progress of any area, linking only to a users run", async () => {
      // Arrange
      vi.mocked(getUserMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        activeRun: { runId: RUN_ID, area: "PUBLICATIONS", mode: "MIGRATE", triggerType: "MANUAL", startedByEmail: "other@example.com", startedAt: STARTED_AT }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().activeRun).toEqual({
        text: "A migration of publications is already in progress, started by other@example.com at 30 November 2026 at 10:00.",
        href: undefined
      });
    });

    it("should say a scheduled run in progress was scheduled rather than show an email", async () => {
      // Arrange
      vi.mocked(getUserMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        activeRun: { runId: RUN_ID, area: "USERS", mode: "MIGRATE", triggerType: "SCHEDULED", startedByEmail: null, startedAt: STARTED_AT }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().activeRun).toEqual({
        text: "A scheduled migration of users is already in progress, started at 30 November 2026 at 10:00.",
        href: `/migration-users-run/${RUN_ID}`
      });
      expect(rendered().activeRun.text).not.toContain("null");
    });

    it("should say the last migration was scheduled rather than show an email", async () => {
      // Arrange
      vi.mocked(getUserMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        lastMigration: { runId: RUN_ID, startedAt: STARTED_AT, triggerType: "SCHEDULED", startedByEmail: null, status: "COMPLETED_WITH_ERRORS" }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().summaryRows[5].value.text).toBe("30 November 2026 at 10:00, scheduled (Completed with errors)");
    });

    it("should mark a scheduled run in the history as Scheduled", async () => {
      // Arrange
      vi.mocked(findRecentUserRuns).mockResolvedValue([buildRun({ mode: "MIGRATE", triggerType: "SCHEDULED", startedByEmail: null })] as never);

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().history[0]).toEqual(expect.objectContaining({ isScheduled: true, startedByText: "Scheduled" }));
    });

    it("should say Scheduled in Welsh for a scheduled run in progress and the last migration", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(getUserMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        lastMigration: { runId: RUN_ID, startedAt: STARTED_AT, triggerType: "SCHEDULED", startedByEmail: null, status: "COMPLETED" },
        activeRun: { runId: RUN_ID, area: "USERS", mode: "MIGRATE", triggerType: "SCHEDULED", startedByEmail: null, startedAt: STARTED_AT }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().activeRun.text).toContain("[WELSH TRANSLATION REQUIRED: 'A scheduled migration of");
      expect(rendered().summaryRows[5].value.text).toContain("scheduled");
      expect(rendered().summaryRows[5].value.text).toContain("[WELSH TRANSLATION REQUIRED:");
    });

    it("should link to a users run in progress", async () => {
      // Arrange
      vi.mocked(getUserMigrationSummary).mockResolvedValue({
        ...EMPTY_SUMMARY,
        activeRun: { runId: RUN_ID, area: "USERS", mode: "MIGRATE", triggerType: "MANUAL", startedByEmail: "a@example.com", startedAt: STARTED_AT }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().activeRun.href).toBe(`/migration-users-run/${RUN_ID}`);
    });

    it("should render Welsh content and keep the language on links", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(findRecentUserRuns).mockResolvedValue([buildRun({ mode: "MIGRATE" })] as never);

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered()).toEqual(expect.objectContaining({ pageTitle: cy.pageTitle, lngParam: "?lng=cy" }));
      expect(rendered().history[0].href).toBe(`/migration-users-run/${RUN_ID}?lng=cy`);
      expect(rendered().history[0].usersCounts).toEqual([cy.counts.migrated(6), cy.counts.skipped(1), cy.counts.failed(1)]);
    });

    it("should show an individual user the confirmation page could not find as a field error, once", async () => {
      // Arrange
      req.session = { migrationUsers: { lookupError: { kind: "ambiguous", query: "shared@example.com" } } } as never;

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered()).toEqual(
        expect.objectContaining({
          errors: [{ text: en.lookupErrors.ambiguous, href: "#individualQuery" }],
          fieldErrors: { individualQuery: { text: en.lookupErrors.ambiguous, highlight: [] } },
          data: { scope: "INDIVIDUAL", individualQuery: "shared@example.com" }
        })
      );
      expect(req.session?.migrationUsers).toEqual({});
    });

    it("should show not found for an unknown individual user", async () => {
      // Arrange
      req.session = { migrationUsers: { lookupError: { kind: "not-found", query: "nobody@example.com" } } } as never;

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().errors).toEqual([{ text: en.lookupErrors.notFound, href: "#individualQuery" }]);
    });
  });

  describe("POST", () => {
    it("should re-render with the error summary and keep the input when no option is chosen", async () => {
      // Arrange
      req.body = { action: "dryRun" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startUserMigration).not.toHaveBeenCalled();
      expect(rendered()).toEqual(expect.objectContaining({ errors: [{ text: en.validation.scopeRequired, href: "#scope" }], data: { action: "dryRun" } }));
      expect(req.auditMetadata).toEqual({ action: "Migrate users dry run" });
    });

    it("should re-render with date errors when From is after To", async () => {
      // Arrange
      req.body = {
        action: "start",
        scope: "DATE_RANGE",
        "lastSignedInFrom-day": "2",
        "lastSignedInFrom-month": "3",
        "lastSignedInFrom-year": "2026",
        "lastSignedInTo-day": "1",
        "lastSignedInTo-month": "3",
        "lastSignedInTo-year": "2026"
      };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().errors).toEqual([{ text: en.validation.fromAfterTo, href: "#lastSignedInFrom-day" }]);
      expect(req.session?.migrationUsers).toBeUndefined();
    });

    it("should start a dry run, audit it and redirect to the run (PRG)", async () => {
      // Arrange
      req.body = { action: "dryRun", scope: "ALL" };
      vi.mocked(startUserMigration).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startUserMigration).toHaveBeenCalledWith({
        mode: "DRY_RUN",
        options: { scope: "ALL" },
        actor: { userId: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" }
      });
      expect(req.auditMetadata).toEqual({
        shouldLog: true,
        action: "Migrate users dry run",
        entityInfo: `Run ID: ${RUN_ID}; Mode: DRY_RUN; Scope: ALL`
      });
      expect(res.redirect).toHaveBeenCalledWith(`/migration-users-run/${RUN_ID}`);
    });

    it("should treat a form submitted with Enter, without a button value, as a dry run", async () => {
      // Arrange
      req.body = { scope: "ALL" };
      vi.mocked(startUserMigration).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startUserMigration).toHaveBeenCalledWith(expect.objectContaining({ mode: "DRY_RUN" }));
    });

    it("should redirect back without an audit entry when a migration is already running", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      req.body = { action: "dryRun", scope: "ALL" };
      vi.mocked(startUserMigration).mockResolvedValue({ kind: "already-running", activeRun: null });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith("/migration-users?lng=cy");
    });

    it("should hold the options in the session and go to the confirmation page to start a migration", async () => {
      // Arrange
      req.body = { action: "start", scope: "INDIVIDUAL", individualQuery: " person@example.com " };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startUserMigration).not.toHaveBeenCalled();
      expect(req.session?.migrationUsers).toEqual({ pendingOptions: { scope: "INDIVIDUAL", query: "person@example.com" } });
      expect(res.redirect).toHaveBeenCalledWith("/migration-users-confirm");
    });

    it("should render the not configured page and start nothing when the source is not configured", async () => {
      // Arrange
      vi.mocked(isUserSourceConfigured).mockReturnValue(false);
      req.body = { action: "dryRun", scope: "ALL" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startUserMigration).not.toHaveBeenCalled();
      expect(rendered()).toEqual(expect.objectContaining({ isConfigured: false }));
      expect(req.auditMetadata).toEqual({ shouldLog: false });
    });
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    for (const key of ["summary", "historyLabels", "validation", "lookupErrors", "dateParts"] as const) {
      expect(Object.keys(en[key]).sort()).toEqual(Object.keys(cy[key]).sort());
    }
  });
});
