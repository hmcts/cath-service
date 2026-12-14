import { checkDryRunGate, countReverseUserSelection, DRY_RUN_MAX_AGE_MS, isOgCathTargetConfigured, startReverseUserMigration } from "@hmcts/migration";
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
  checkDryRunGate: vi.fn(),
  countReverseUserSelection: vi.fn(),
  isOgCathTargetConfigured: vi.fn(),
  startReverseUserMigration: vi.fn()
}));

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: { MIGRATE_REVERSE_USERS: "Reverse migrate users" }
}));

const TEMPLATE = "migration-reverse-users-confirm/index";
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const DRY_RUN_ID = "0b4f6c3e-5d2a-4a8b-9c1d-2e3f4a5b6c7d";
const OPTIONS = { scope: "DATE_RANGE" as const, changedFrom: "2001-01-01", changedTo: "2001-01-31" };
const ADMIN = { id: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };
const READY = {
  kind: "ready" as const,
  dryRun: {
    runId: DRY_RUN_ID,
    startedAt: new Date("2026-12-01T10:00:00Z"),
    startedByEmail: "dry@example.com",
    tallies: [
      { recordType: "USER", migrated: 2 },
      { recordType: "SUBSCRIPTION", migrated: 4 }
    ]
  } as never
};

describe("migration-reverse-users-confirm page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const getHandler = GET[GET.length - 1];
  const postHandler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {}, session: { migrationReverseUsers: { pendingOptions: OPTIONS } } as unknown as Request["session"], user: ADMIN as Request["user"] };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(isOgCathTargetConfigured).mockReturnValue(true);
    vi.mocked(countReverseUserSelection).mockResolvedValue({ users: 5, subscriptions: 9 });
    vi.mocked(checkDryRunGate).mockResolvedValue(READY);
  });

  function rendered() {
    return vi.mocked(res.render!).mock.calls[0][1] as Record<string, any>;
  }

  it("should require the system admin role on GET and POST", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
    expect(POST).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  describe("GET", () => {
    it("should show the selection, live AI CaTH counts and the gating dry run's figure when the gate passes", async () => {
      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(checkDryRunGate).toHaveBeenCalledWith(OPTIONS, expect.any(Date));
      expect(countReverseUserSelection).toHaveBeenCalledWith(OPTIONS);
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ pageTitle: en.pageTitle, isReady: true, blockedText: undefined }));
      expect(rendered().selectionRows.map((row: any) => [row.key.text, row.value.text])).toEqual([
        ["Records selected", "Records created or changed between dates: 1 January 2001 to 31 January 2001"],
        ["Users selected in AI CaTH", "5"],
        ["Subscriptions selected in AI CaTH", "9"],
        ["Would be written to OG CaTH", "2 users and 4 subscriptions, from the dry run at 1 December 2026 at 10:00 by dry@example.com"]
      ]);
    });

    it.each(["NO_MATCHING_DRY_RUN", "DRY_RUN_TOO_OLD", "MIGRATION_SINCE"] as const)("should show the %s reason and no would-write figure", async (reason) => {
      // Arrange
      vi.mocked(checkDryRunGate).mockResolvedValue({ kind: "blocked", reason });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered()).toEqual(expect.objectContaining({ isReady: false, blockedText: en.gate[reason] }));
      expect(rendered().selectionRows).toHaveLength(3);
    });

    it("should say 1 hour, the same as DRY_RUN_MAX_AGE_MS", () => {
      expect(DRY_RUN_MAX_AGE_MS).toBe(60 * 60 * 1000);
      expect(en.gate.DRY_RUN_TOO_OLD).toContain("more than 1 hour ago");
      expect(cy.gate.DRY_RUN_TOO_OLD).toContain("1 hour");
    });

    it.each([
      { name: "there are no options in the session", arrange: (request: Partial<Request>) => (request.session = {} as Request["session"]) },
      { name: "the target is not configured", arrange: () => vi.mocked(isOgCathTargetConfigured).mockReturnValue(false) }
    ])("should redirect back when $name", async ({ arrange }) => {
      // Arrange
      res.locals = { locale: "cy" };
      arrange(req);

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-reverse-users?lng=cy");
      expect(checkDryRunGate).not.toHaveBeenCalled();
    });

    it("should render Welsh content", async () => {
      // Arrange
      res.locals = { locale: "cy" };

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered()).toEqual(expect.objectContaining({ pageTitle: cy.pageTitle, lngParam: "?lng=cy" }));
    });
  });

  describe("POST", () => {
    it("should check the gate again, start the reverse migration, audit it with the gating dry run and redirect to the run", async () => {
      // Arrange
      req.body = { action: "confirm" };
      vi.mocked(startReverseUserMigration).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(checkDryRunGate).toHaveBeenCalledWith(OPTIONS, expect.any(Date));
      expect(startReverseUserMigration).toHaveBeenCalledWith({
        mode: "MIGRATE",
        options: OPTIONS,
        actor: { userId: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" }
      });
      expect(req.auditMetadata).toEqual({
        shouldLog: true,
        action: "Reverse migrate users",
        entityInfo: `Run ID: ${RUN_ID}; Mode: MIGRATE; Scope: DATE_RANGE; Changed from: 2001-01-01; Changed to: 2001-01-31; Dry run id: ${DRY_RUN_ID}`
      });
      expect(req.session?.migrationReverseUsers).toEqual({});
      expect(res.redirect).toHaveBeenCalledWith(`/migration-reverse-users-run/${RUN_ID}`);
    });

    it.each(["NO_MATCHING_DRY_RUN", "DRY_RUN_TOO_OLD", "MIGRATION_SINCE"] as const)(
      "should re-render the blocked page for %s, starting nothing and auditing nothing",
      async (reason) => {
        // Arrange
        req.body = { action: "confirm" };
        vi.mocked(checkDryRunGate).mockResolvedValue({ kind: "blocked", reason });

        // Act
        await postHandler(req as Request, res as Response, vi.fn());

        // Assert
        expect(startReverseUserMigration).not.toHaveBeenCalled();
        expect(req.auditMetadata).toEqual({ shouldLog: false });
        expect(rendered()).toEqual(expect.objectContaining({ isReady: false, blockedText: en.gate[reason] }));
        expect(req.session?.migrationReverseUsers).toEqual({ pendingOptions: OPTIONS });
      }
    );

    it("should refuse a POST when the gate passed on GET but the dry run has expired since", async () => {
      // Arrange
      vi.mocked(checkDryRunGate).mockResolvedValueOnce(READY).mockResolvedValueOnce({ kind: "blocked", reason: "DRY_RUN_TOO_OLD" });
      await getHandler(req as Request, res as Response, vi.fn());
      req.body = { action: "confirm" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(vi.mocked(res.render!).mock.calls[0][1]).toEqual(expect.objectContaining({ isReady: true }));
      expect(vi.mocked(res.render!).mock.calls[1][1]).toEqual(expect.objectContaining({ isReady: false, blockedText: en.gate.DRY_RUN_TOO_OLD }));
      expect(startReverseUserMigration).not.toHaveBeenCalled();
    });

    it.each([
      { name: "cancel", body: { action: "cancel" } },
      { name: "no action", body: {} }
    ])("should start nothing and go back on $name", async ({ body }) => {
      // Arrange
      req.body = body;

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startReverseUserMigration).not.toHaveBeenCalled();
      expect(checkDryRunGate).not.toHaveBeenCalled();
      expect(req.session?.migrationReverseUsers).toEqual({});
      expect(res.redirect).toHaveBeenCalledWith("/migration-reverse-users");
    });

    it("should start nothing when the session has no options", async () => {
      // Arrange
      req.session = {} as Request["session"];
      req.body = { action: "confirm" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startReverseUserMigration).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/migration-reverse-users");
    });

    it("should go back with no audit entry when a run is already in progress", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      req.body = { action: "confirm" };
      vi.mocked(startReverseUserMigration).mockResolvedValue({ kind: "already-running", activeRun: null });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith("/migration-reverse-users?lng=cy");
    });
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    expect(Object.keys(en.selection).sort()).toEqual(Object.keys(cy.selection).sort());
    expect(Object.keys(en.gate).sort()).toEqual(Object.keys(cy.gate).sort());
  });
});
