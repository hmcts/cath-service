import { previewUserMigration, startUserMigration } from "@hmcts/migration";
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
  previewUserMigration: vi.fn(),
  startUserMigration: vi.fn()
}));

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: { MIGRATE_USERS: "Migrate users" }
}));

const TEMPLATE = "migration-users-confirm/index";
const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";
const ADMIN = { id: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" };

describe("migration-users-confirm page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  const getHandler = GET[GET.length - 1];
  const postHandler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {}, query: {}, session: { migrationUsers: { pendingOptions: { scope: "ALL" } } } as never, user: ADMIN as Request["user"] };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  function rendered() {
    return vi.mocked(res.render!).mock.calls[0][1] as Record<string, any>;
  }

  it("should require the system admin role on GET and POST", () => {
    expect(GET).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
    expect(POST).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  describe("GET", () => {
    it("should redirect to the options page when there are no options in the session", async () => {
      // Arrange
      req.session = {} as never;

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-users");
      expect(previewUserMigration).not.toHaveBeenCalled();
    });

    it("should show how many users and subscriptions will be migrated", async () => {
      // Arrange
      vi.mocked(previewUserMigration).mockResolvedValue({ kind: "ready", counts: { users: 8, subscriptions: 12 } });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(previewUserMigration).toHaveBeenCalledWith({ scope: "ALL" });
      expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ pageTitle: en.pageTitle, ogUser: undefined }));
      expect(rendered().selectionRows.map((row: any) => row.value.text)).toEqual(["All users", "8", "12"]);
    });

    it("should preview an individual user and their subscriptions", async () => {
      // Arrange
      req.session = { migrationUsers: { pendingOptions: { scope: "INDIVIDUAL", query: "person@example.com" } } } as never;
      vi.mocked(previewUserMigration).mockResolvedValue({
        kind: "ready",
        counts: { users: 1, subscriptions: 1 },
        user: {
          userId: "pip-1",
          email: "person@example.com",
          name: "Pat Person",
          role: "VERIFIED",
          provenance: "PI_AAD",
          lastSignedInDate: undefined,
          subscriptions: [{ channel: "EMAIL", searchType: "LOCATION_ID", searchValue: "1", description: "Oxford" }]
        }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().ogUser.rows.map((row: any) => row.value.text)).toEqual([
        "pip-1",
        "person@example.com",
        "Pat Person",
        "VERIFIED",
        "PI_AAD",
        en.user.neverSignedIn
      ]);
      expect(rendered().ogUser.subscriptionRows).toEqual([[{ text: "EMAIL" }, { text: "LOCATION_ID" }, { text: "1" }, { text: "Oxford" }]]);
      expect(rendered().selectionRows[0].value.text).toBe("Individual user: person@example.com");
    });

    it("should format the individual user's last sign in", async () => {
      // Arrange
      req.session = { migrationUsers: { pendingOptions: { scope: "INDIVIDUAL", query: "pip-1" } } } as never;
      vi.mocked(previewUserMigration).mockResolvedValue({
        kind: "ready",
        counts: { users: 1, subscriptions: 0 },
        user: { userId: "pip-1", email: "", name: "", role: "", provenance: "", lastSignedInDate: "2026-01-15T09:00:00Z", subscriptions: [] }
      });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().ogUser.rows[5].value.text).toBe("15 January 2026 at 09:00");
    });

    it.each(["not-found", "ambiguous"] as const)("should send a %s individual user back to the options page with the search", async (kind) => {
      // Arrange
      res.locals = { locale: "cy" };
      req.session = { migrationUsers: { pendingOptions: { scope: "INDIVIDUAL", query: "shared@example.com" } } } as never;
      vi.mocked(previewUserMigration).mockResolvedValue({ kind });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(req.session?.migrationUsers).toEqual({ lookupError: { kind, query: "shared@example.com" } });
      expect(res.redirect).toHaveBeenCalledWith("/migration-users?lng=cy");
    });

    it("should show an error summary without a link when OG CaTH cannot be reached", async () => {
      // Arrange
      vi.mocked(previewUserMigration).mockResolvedValue({ kind: "unavailable" });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered().errors).toEqual([{ text: "OG CaTH could not be reached. Try again later." }]);
      expect(rendered().selectionRows).toBeUndefined();
    });

    it("should redirect to the options page when the source is not configured", async () => {
      // Arrange
      vi.mocked(previewUserMigration).mockResolvedValue({ kind: "not-configured" });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.redirect).toHaveBeenCalledWith("/migration-users");
    });

    it("should render Welsh content", async () => {
      // Arrange
      res.locals = { locale: "cy" };
      vi.mocked(previewUserMigration).mockResolvedValue({ kind: "ready", counts: { users: 0, subscriptions: 0 } });

      // Act
      await getHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(rendered()).toEqual(expect.objectContaining({ pageTitle: cy.pageTitle, lngParam: "?lng=cy" }));
    });
  });

  describe("POST", () => {
    it("should start the migration, clear the session, audit it and redirect to the run", async () => {
      // Arrange
      req.body = { action: "confirm" };
      vi.mocked(startUserMigration).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startUserMigration).toHaveBeenCalledWith({
        mode: "MIGRATE",
        options: { scope: "ALL" },
        actor: { userId: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" }
      });
      expect(req.session?.migrationUsers).toEqual({});
      expect(req.auditMetadata).toEqual({ shouldLog: true, action: "Migrate users", entityInfo: `Run ID: ${RUN_ID}; Mode: MIGRATE; Scope: ALL` });
      expect(res.redirect).toHaveBeenCalledWith(`/migration-users-run/${RUN_ID}`);
    });

    it("should redirect back without an audit entry when a migration is already running", async () => {
      // Arrange
      req.body = { action: "confirm" };
      vi.mocked(startUserMigration).mockResolvedValue({ kind: "already-running", activeRun: null });

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(req.auditMetadata).toEqual({ shouldLog: false });
      expect(res.redirect).toHaveBeenCalledWith("/migration-users");
    });

    it("should cancel without starting anything", async () => {
      // Arrange
      req.body = { action: "cancel" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startUserMigration).not.toHaveBeenCalled();
      expect(req.session?.migrationUsers).toEqual({});
      expect(res.redirect).toHaveBeenCalledWith("/migration-users");
    });

    it("should start nothing when the session was lost before confirming", async () => {
      // Arrange
      req.session = {} as never;
      req.body = { action: "confirm" };

      // Act
      await postHandler(req as Request, res as Response, vi.fn());

      // Assert
      expect(startUserMigration).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith("/migration-users");
    });
  });

  it("should have the same content keys in English and Welsh", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(cy).sort());
    for (const key of ["selection", "user", "subscription"] as const) {
      expect(Object.keys(en[key]).sort()).toEqual(Object.keys(cy[key]).sort());
    }
  });

  it("should not log the user being searched for", async () => {
    // Arrange
    req.session = { migrationUsers: { pendingOptions: { scope: "ALL" } } } as never;
    vi.mocked(previewUserMigration).mockResolvedValue({ kind: "unavailable" });

    // Act
    await getHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.not.stringContaining("@"));
  });
});
