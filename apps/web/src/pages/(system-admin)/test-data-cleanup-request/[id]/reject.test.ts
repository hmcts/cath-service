import { rejectTestDataCleanupRequest, renderTestDataCleanupNotFound } from "@hmcts/system-admin-pages";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./reject.js";

const gate = vi.hoisted(() => vi.fn());
const roleGuard = vi.hoisted(() => vi.fn());

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn((roles: string[]) => (roles.join() === "SYSTEM_ADMIN" ? roleGuard : vi.fn())),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

vi.mock("@hmcts/web-core", () => ({
  getParam: (params: Record<string, string>, key: string) => params[key]
}));

vi.mock("@hmcts/system-admin-pages", () => ({
  rejectTestDataCleanupRequest: vi.fn(),
  renderTestDataCleanupNotFound: vi.fn(),
  requireTestDataCleanupEnabled: () => gate
}));

const ID = "6f1c2c3e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const USER = { id: "admin-id", email: "admin@example.com" };

describe("test-data-cleanup-request reject", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  const handler = POST[POST.length - 1];

  beforeEach(() => {
    vi.clearAllMocks();
    req = { params: { id: ID }, user: USER as any, session: {} as any };
    res = { redirect: vi.fn(), locals: { locale: "en" } };
  });

  it("should put the non-prod gate before the system admin role check", () => {
    // Assert
    expect(POST.slice(0, 2)).toEqual([gate, roleGuard]);
  });

  it.each([
    [false, "rejected"],
    [true, "withdrawn"]
  ])("should reject and show the %s notice on the requests list", async (isWithdrawal, notice) => {
    // Arrange
    vi.mocked(rejectTestDataCleanupRequest).mockResolvedValue({ kind: "rejected", isWithdrawal });

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(rejectTestDataCleanupRequest).toHaveBeenCalledWith(ID, USER);
    expect(req.auditMetadata).toEqual({ shouldLog: false });
    expect((req.session as any).testDataCleanupNotice).toBe(notice);
    expect(res.redirect).toHaveBeenCalledWith("/test-data-cleanup-requests");
  });

  it("should send a request that is no longer pending back to its page with the refusal", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    vi.mocked(rejectTestDataCleanupRequest).mockResolvedValue({ kind: "not-pending", status: "COMPLETED" });

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect((req.session as any).testDataCleanupErrors).toEqual(["not-pending"]);
    expect(res.redirect).toHaveBeenCalledWith(`/test-data-cleanup-request/${ID}?lng=cy`);
  });

  it("should render not found for an unknown request", async () => {
    // Arrange
    vi.mocked(rejectTestDataCleanupRequest).mockResolvedValue({ kind: "not-found" });

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(renderTestDataCleanupNotFound).toHaveBeenCalledWith(res);
  });
});
