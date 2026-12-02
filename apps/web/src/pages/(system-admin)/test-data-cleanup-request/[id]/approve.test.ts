import { approveAndRunTestDataCleanup, renderTestDataCleanupNotFound } from "@hmcts/system-admin-pages";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./approve.js";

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
  approveAndRunTestDataCleanup: vi.fn(),
  renderTestDataCleanupNotFound: vi.fn(),
  requireTestDataCleanupEnabled: () => gate
}));

const ID = "6f1c2c3e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const USER = { id: "approver-id", email: "approver@example.com" };

describe("test-data-cleanup-request approve", () => {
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

  it("should approve as the signed-in admin and redirect to the completion page", async () => {
    // Arrange
    vi.mocked(approveAndRunTestDataCleanup).mockResolvedValue({ kind: "approved", request: { id: ID } as any });

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(approveAndRunTestDataCleanup).toHaveBeenCalledWith(ID, USER);
    expect(req.auditMetadata).toEqual({ shouldLog: false });
    expect(res.redirect).toHaveBeenCalledWith(`/test-data-cleanup-complete/${ID}`);
  });

  it("should keep the Welsh language on the redirect", async () => {
    // Arrange
    res.locals = { locale: "cy" };
    vi.mocked(approveAndRunTestDataCleanup).mockResolvedValue({ kind: "approved", request: { id: ID } as any });

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.redirect).toHaveBeenCalledWith(`/test-data-cleanup-complete/${ID}?lng=cy`);
  });

  it.each([
    [{ kind: "self-approval" }, "self-approval"],
    [{ kind: "not-pending", status: "COMPLETED" }, "not-pending"],
    [{ kind: "counts-increased", increased: ["users"] }, "counts-increased"]
  ] as const)("should send %j back to the request page with the refusal", async (result, refusal) => {
    // Arrange
    vi.mocked(approveAndRunTestDataCleanup).mockResolvedValue(result as any);

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect((req.session as any).testDataCleanupErrors).toEqual([refusal]);
    expect(req.auditMetadata).toBeUndefined();
    expect(res.redirect).toHaveBeenCalledWith(`/test-data-cleanup-request/${ID}`);
  });

  it("should send a run whose result could not be saved back to the request page without a refused-attempt audit", async () => {
    // Arrange
    vi.mocked(approveAndRunTestDataCleanup).mockResolvedValue({ kind: "completion-not-recorded" });

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect((req.session as any).testDataCleanupErrors).toEqual(["completion-not-recorded"]);
    expect(req.auditMetadata).toEqual({ shouldLog: false });
    expect(res.redirect).toHaveBeenCalledWith(`/test-data-cleanup-request/${ID}`);
  });

  it("should render not found for an unknown request", async () => {
    // Arrange
    vi.mocked(approveAndRunTestDataCleanup).mockResolvedValue({ kind: "not-found" });

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(renderTestDataCleanupNotFound).toHaveBeenCalledWith(res);
    expect(res.redirect).not.toHaveBeenCalled();
  });
});
