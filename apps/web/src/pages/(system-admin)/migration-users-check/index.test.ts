import { isUserSourceConfigured, startUserMigration } from "@hmcts/migration";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => "requireRole(SYSTEM_ADMIN)"),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/migration", () => ({
  describeRunStartForAudit: (runId: string, mode: string) => `Run ID: ${runId}; Mode: ${mode}; Scope: ALL`,
  isUserSourceConfigured: vi.fn(),
  RUN_MODE: { CHECK: "CHECK" },
  startUserMigration: vi.fn(),
  toRunActor: (user: { id: string; email: string }) => ({ userId: user.id, email: user.email, role: "SYSTEM_ADMIN", provenance: "SSO" })
}));

vi.mock("@hmcts/system-admin-pages", () => ({
  AuditLogAction: { CHECK_USERS_MIGRATION: "Check users migration" }
}));

const RUN_ID = "7f1d6c1e-6b1d-4c1a-9a4b-1f2e3d4c5b6a";

describe("migration-users-check", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const postHandler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { body: {}, user: { id: "admin-id", email: "admin@example.com" } as Request["user"] };
    res = { redirect: vi.fn(), locals: { locale: "en" } };
    vi.mocked(isUserSourceConfigured).mockReturnValue(true);
  });

  it("should require the system admin role", () => {
    expect(POST).toEqual(["requireRole(SYSTEM_ADMIN)", expect.any(Function)]);
  });

  it("should start a check of all users, audit it and redirect back to the page", async () => {
    // Arrange
    vi.mocked(startUserMigration).mockResolvedValue({ kind: "acquired", runId: RUN_ID });

    // Act
    await postHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(startUserMigration).toHaveBeenCalledWith({
      mode: "CHECK",
      options: { scope: "ALL" },
      actor: { userId: "admin-id", email: "admin@example.com", role: "SYSTEM_ADMIN", provenance: "SSO" }
    });
    expect(req.auditMetadata).toEqual({ shouldLog: true, action: "Check users migration", entityInfo: `Run ID: ${RUN_ID}; Mode: CHECK; Scope: ALL` });
    expect(res.redirect).toHaveBeenCalledWith("/migration-users");
  });

  it("should redirect back without an audit entry when a migration is already running", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    vi.mocked(startUserMigration).mockResolvedValue({ kind: "already-running", activeRun: null });

    // Act
    await postHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(req.auditMetadata).toEqual({ shouldLog: false });
    expect(res.redirect).toHaveBeenCalledWith("/migration-users?lng=cy");
  });

  it("should start nothing when the source is not configured", async () => {
    // Arrange
    vi.mocked(isUserSourceConfigured).mockReturnValue(false);

    // Act
    await postHandler(req as Request, res as Response, vi.fn());

    // Assert
    expect(startUserMigration).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith("/migration-users");
  });
});
