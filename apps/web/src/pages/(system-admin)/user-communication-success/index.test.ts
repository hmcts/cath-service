import { requireRole } from "@hmcts/auth";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cy } from "./cy.js";
import { en } from "./en.js";
import { GET } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: vi.fn(() => (_req: Request, _res: Response, next: () => void) => next()),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

const ROLE_GUARD_CALLS = [...vi.mocked(requireRole).mock.calls];
const TEMPLATE = "user-communication-success/index";

describe("user-communication-success page", () => {
  const handler = GET[GET.length - 1];
  let req: Partial<Request>;
  let res: Partial<Response>;
  let session: Record<string, unknown>;

  beforeEach(() => {
    vi.clearAllMocks();
    session = {};
    req = { query: {}, session: session as unknown as Request["session"] };
    res = { render: vi.fn(), redirect: vi.fn(), locals: { locale: "en" } };
  });

  it("should restrict GET to system admins only", () => {
    expect(ROLE_GUARD_CALLS).toEqual([[["SYSTEM_ADMIN"]]]);
    expect(GET).toHaveLength(2);
  });

  it.each([
    ["created", en.titleCreated],
    ["updated", en.titleUpdated],
    ["deleted", en.titleDeleted]
  ])("should render the %s confirmation and clear the session", async (operation, title) => {
    // Arrange
    session.userCommunication = { operation };

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith(TEMPLATE, { en, cy, t: en, title });
    expect(session.userCommunication).toBeUndefined();
  });

  it("should render the Welsh confirmation when the locale is Welsh", async () => {
    // Arrange
    session.userCommunication = { operation: "deleted" };
    res.locals = { locale: "cy" };

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.render).toHaveBeenCalledWith(TEMPLATE, expect.objectContaining({ t: cy, title: cy.titleDeleted }));
  });

  it("should redirect to the list when there is no operation in the session", async () => {
    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.redirect).toHaveBeenCalledWith("/user-communication-management");
    expect(res.render).not.toHaveBeenCalled();
  });

  it("should keep the Welsh locale on the redirect to the list", async () => {
    // Arrange
    res.locals = { locale: "cy" };

    // Act
    await handler(req as Request, res as Response, vi.fn());

    // Assert
    expect(res.redirect).toHaveBeenCalledWith("/user-communication-management?lng=cy");
  });
});
