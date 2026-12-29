import { USER_ROLES } from "@hmcts/account";
import { createOrUpdateUser } from "@hmcts/account/repository/query";
import { isSsoConfigured } from "@hmcts/auth";
import type { Request, Response } from "express";
import passport from "passport";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./index.js";

// Mock passport
vi.mock("passport", () => ({
  default: {
    authenticate: vi.fn(() => (_req: Request, _res: Response, next: () => void) => next())
  }
}));

// Mock createOrUpdateUser
vi.mock("@hmcts/account/repository/query", () => ({
  createOrUpdateUser: vi.fn().mockResolvedValue({})
}));

vi.mock("@hmcts/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@hmcts/auth")>();
  return {
    isSsoConfigured: vi.fn().mockReturnValue(true),
    consumeReturnTo: actual.consumeReturnTo
  };
});

describe("SSO callback guard middleware", () => {
  const guardMiddleware = GET[0] as (req: Request, res: Response, next: () => void) => void;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return 503 and not call passport when SSO is not configured", () => {
    vi.mocked(isSsoConfigured).mockImplementation(() => false);
    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const req = {} as Request;
    const res = {
      status: vi.fn().mockReturnThis(),
      send: vi.fn()
    } as unknown as Response;
    const next = vi.fn();

    guardMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.send).toHaveBeenCalledWith("SSO authentication is not available. Please check configuration.");
    expect(passport.authenticate).not.toHaveBeenCalled();
    consoleWarnSpy.mockRestore();
  });

  it("should call passport.authenticate with sso-oidc strategy when SSO is configured", () => {
    vi.mocked(isSsoConfigured).mockImplementation(() => true);

    const mockMiddleware = vi.fn();
    vi.mocked(passport.authenticate).mockReturnValue(mockMiddleware as any);

    const req = {} as Request;
    const res = {} as Response;
    const next = vi.fn();

    guardMiddleware(req, res, next);

    expect(passport.authenticate).toHaveBeenCalledWith("sso-oidc", {
      failureRedirect: "/login",
      failureMessage: true
    });
    expect(mockMiddleware).toHaveBeenCalledWith(req, res, next);
  });
});

describe("SSO Return handler", () => {
  const handler = GET[GET.length - 1] as (req: Request, res: Response) => Promise<void>;

  beforeEach(async () => {
    const { createOrUpdateUser } = await import("@hmcts/account/repository/query");
    vi.mocked(createOrUpdateUser).mockResolvedValue({ userId: "db-user-id" } as any);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should redirect to /auth/login when no user data", async () => {
    const req = {
      user: undefined,
      isAuthenticated: () => false,
      session: {}
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    await handler(req, res);

    expect(res.redirect).toHaveBeenCalledWith("/login");
  });

  it("should redirect to /sso/rejected when user has no role", async () => {
    const req = {
      user: {
        id: "user-1",
        email: "user@example.com",
        displayName: "Test User",
        roles: [],
        groupIds: [],
        role: undefined
      },
      isAuthenticated: () => true,
      session: {}
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    await handler(req, res);

    expect(res.redirect).toHaveBeenCalledWith("/sso-rejected-login");
  });

  it("should redirect system admin to /system-admin-dashboard by default", async () => {
    const user = {
      id: "user-1",
      email: "admin@example.com",
      displayName: "Admin User",
      roles: ["System Admin"],
      groupIds: ["group-1"],
      role: USER_ROLES.SYSTEM_ADMIN
    };

    const req = {
      user,
      isAuthenticated: () => true,
      session: { regenerate: vi.fn((cb) => cb(null)), returnTo: undefined },
      login: vi.fn((_u, cb) => cb(null))
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    (req.session as any).save = vi.fn((cb: any) => cb(null));

    await handler(req, res);

    expect(res.redirect).toHaveBeenCalledWith("/system-admin-dashboard");
  });

  it("should redirect internal admin to /admin-dashboard by default", async () => {
    const user = {
      id: "user-2",
      email: "admin@example.com",
      displayName: "Admin User",
      roles: ["Internal Admin"],
      groupIds: ["group-2"],
      role: USER_ROLES.INTERNAL_ADMIN_CTSC
    };

    const req = {
      user,
      isAuthenticated: () => true,
      session: { regenerate: vi.fn((cb) => cb(null)), returnTo: undefined },
      login: vi.fn((_u, cb) => cb(null))
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    (req.session as any).save = vi.fn((cb: any) => cb(null));

    await handler(req, res);

    expect(res.redirect).toHaveBeenCalledWith("/admin-dashboard");
  });

  it("should redirect local admin to /admin-dashboard by default", async () => {
    const user = {
      id: "user-3",
      email: "admin@example.com",
      displayName: "Admin User",
      roles: ["Local Admin"],
      groupIds: ["group-3"],
      role: USER_ROLES.INTERNAL_ADMIN_LOCAL
    };

    const req = {
      user,
      isAuthenticated: () => true,
      session: { regenerate: vi.fn((cb) => cb(null)), returnTo: undefined },
      login: vi.fn((_u, cb) => cb(null))
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    (req.session as any).save = vi.fn((cb: any) => cb(null));

    await handler(req, res);

    expect(res.redirect).toHaveBeenCalledWith("/admin-dashboard");
  });

  it("should redirect to returnTo URL when present in session", async () => {
    const user = {
      id: "user-4",
      email: "admin@example.com",
      displayName: "Admin User",
      roles: ["System Admin"],
      groupIds: ["group-1"],
      role: USER_ROLES.SYSTEM_ADMIN
    };

    const req = {
      user,
      isAuthenticated: () => true,
      session: { regenerate: vi.fn((cb) => cb(null)), returnTo: "/some/page" },
      login: vi.fn((_u, cb) => cb(null))
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    (req.session as any).save = vi.fn((cb: any) => cb(null));

    await handler(req, res);

    expect(res.redirect).toHaveBeenCalledWith("/some/page");
  });

  it("should ignore an off-site returnTo and redirect to the role-based dashboard", async () => {
    const user = {
      id: "user-4",
      email: "admin@example.com",
      displayName: "Admin User",
      roles: ["System Admin"],
      groupIds: ["group-1"],
      role: USER_ROLES.SYSTEM_ADMIN
    };

    const req = {
      user,
      isAuthenticated: () => true,
      session: { regenerate: vi.fn((cb) => cb(null)), returnTo: "/\\evil.com" },
      login: vi.fn((_u, cb) => cb(null))
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    (req.session as any).save = vi.fn((cb: any) => cb(null));

    await handler(req, res);

    expect(res.redirect).toHaveBeenCalledWith("/system-admin-dashboard");
  });

  it("should redirect to /login with db_error when createOrUpdateUser fails", async () => {
    // Arrange
    vi.mocked(createOrUpdateUser).mockRejectedValue(new Error("DB connection failed"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const user = {
      id: "user-db-err",
      email: "admin@example.com",
      displayName: "Admin User",
      roles: ["System Admin"],
      groupIds: ["group-1"],
      role: USER_ROLES.SYSTEM_ADMIN
    };

    const req = {
      user,
      isAuthenticated: () => true,
      session: { regenerate: vi.fn((cb) => cb(null)), returnTo: undefined },
      login: vi.fn((_u, cb) => cb(null))
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    // Act
    await handler(req, res);

    // Assert
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "SSO callback: failed to create/update user",
      expect.objectContaining({
        userEmail: "admin@example.com",
        userId: "user-db-err"
      })
    );
    expect(res.redirect).toHaveBeenCalledWith("/login?error=db_error");
    expect(req.login).not.toHaveBeenCalled();

    consoleErrorSpy.mockRestore();
  });

  it("should redirect to /auth/login on session regeneration error", async () => {
    const user = {
      id: "user-5",
      email: "admin@example.com",
      displayName: "Admin User",
      roles: ["System Admin"],
      groupIds: ["group-1"],
      role: USER_ROLES.SYSTEM_ADMIN
    };

    const req = {
      user,
      isAuthenticated: () => true,
      session: {
        regenerate: vi.fn((cb) => cb(new Error("Regeneration failed"))),
        returnTo: undefined
      },
      login: vi.fn()
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    await handler(req, res);

    expect(res.redirect).toHaveBeenCalledWith("/login");
  });

  it("should redirect to /auth/login on login error", async () => {
    const user = {
      id: "user-6",
      email: "admin@example.com",
      displayName: "Admin User",
      roles: ["System Admin"],
      groupIds: ["group-1"],
      role: USER_ROLES.SYSTEM_ADMIN
    };

    const req = {
      user,
      isAuthenticated: () => true,
      session: {
        regenerate: vi.fn((cb) => cb(null)),
        returnTo: undefined
      },
      login: vi.fn((_u, cb) => cb(new Error("Login failed")))
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    await handler(req, res);

    expect(res.redirect).toHaveBeenCalledWith("/login");
  });

  it("should redirect to /auth/login on session save error", async () => {
    const user = {
      id: "user-7",
      email: "admin@example.com",
      displayName: "Admin User",
      roles: ["System Admin"],
      groupIds: ["group-1"],
      role: USER_ROLES.SYSTEM_ADMIN
    };

    const req = {
      user,
      isAuthenticated: () => true,
      session: {
        regenerate: vi.fn((cb) => cb(null)),
        returnTo: undefined
      },
      login: vi.fn((_u, cb) => cb(null))
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    (req.session as any).save = vi.fn((cb: any) => cb(new Error("Save failed")));

    await handler(req, res);

    expect(res.redirect).toHaveBeenCalledWith("/login");
  });

  it("should clear returnTo from session after redirect", async () => {
    const user = {
      id: "user-8",
      email: "admin@example.com",
      displayName: "Admin User",
      roles: ["System Admin"],
      groupIds: ["group-1"],
      role: USER_ROLES.SYSTEM_ADMIN
    };

    const session = {
      regenerate: vi.fn((cb) => cb(null)),
      returnTo: "/target/page",
      save: vi.fn((cb: any) => cb(null))
    };

    const req = {
      user,
      isAuthenticated: () => true,
      session,
      login: vi.fn((_u, cb) => cb(null))
    } as unknown as Request;

    const res = {
      redirect: vi.fn()
    } as unknown as Response;

    await handler(req, res);

    expect(session.returnTo).toBeUndefined();
  });
});
