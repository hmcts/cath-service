import type { Request, RequestHandler, Response } from "express";
import { describe, expect, it, vi } from "vitest";

const { roleGuard } = vi.hoisted(() => ({ roleGuard: vi.fn((_req: unknown, _res: unknown, next: () => void) => next()) }));

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => roleGuard),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

const { requireRole } = await import("@hmcts/auth");
const { GET, POST } = await import("./index.js");
// Read before the global clearMocks resets the call history
const requestedRoles = vi.mocked(requireRole).mock.calls.map(([roles]) => roles);
const { cy } = await import("./cy.js");
const { en } = await import("./en.js");

function lastHandler(handlers: RequestHandler[]) {
  return handlers[handlers.length - 1] as (req: Request, res: Response) => Promise<void>;
}

describe("add-court-details page", () => {
  it("should refuse anyone who is not a system admin before the handler runs", () => {
    // Assert
    expect(requestedRoles.every((roles) => roles.length === 1 && roles[0] === "SYSTEM_ADMIN")).toBe(true);
    expect(requestedRoles.length).toBeGreaterThan(0);
    expect(GET[0]).toBe(roleGuard);
    expect(POST[0]).toBe(roleGuard);
  });

  it("should start a new add journey from the hub link", async () => {
    // Arrange
    const session: Record<string, unknown> = {};
    const res = { locals: { locale: "en" }, redirect: vi.fn(), render: vi.fn() } as unknown as Response;

    // Act
    await lastHandler(GET)({ session, query: { new: "true" }, body: {} } as unknown as Request, res);

    // Assert
    expect(session.addCourt).toEqual({ completedSteps: [] });
    expect(res.redirect).toHaveBeenCalledWith("/add-court-details");
  });

  it("should have the same content keys in English and Welsh", () => {
    // Assert
    expect(Object.keys(cy).sort()).toEqual(Object.keys(en).sort());
  });
});
