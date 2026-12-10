import { getUserMessages } from "@hmcts/user-communication";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./index.js";

vi.mock("@hmcts/user-communication", () => ({
  getUserMessages: vi.fn().mockResolvedValue([])
}));

describe("system-admin-dashboard page", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;

  beforeEach(() => {
    vi.clearAllMocks();

    req = {
      query: {},
      user: {
        id: "test-user-id",
        email: "test@example.com",
        roles: ["SYSTEM_ADMIN"]
      } as any
    };

    res = {
      render: vi.fn(),
      locals: {}
    };
  });

  it("should render dashboard page in English", async () => {
    // GET is an array with middleware, the last one is the handler
    const handler = GET[GET.length - 1];
    await handler(req as Request, res as Response, vi.fn());

    expect(res.render).toHaveBeenCalledWith(
      "system-admin-dashboard/index",
      expect.objectContaining({
        user: expect.objectContaining({
          email: "test@example.com"
        })
      })
    );
  });

  it("should render dashboard page in Welsh", async () => {
    req.query = { lng: "cy" };
    const handler = GET[GET.length - 1];
    await handler(req as Request, res as Response, vi.fn());

    expect(res.render).toHaveBeenCalledWith(
      "system-admin-dashboard/index",
      expect.objectContaining({
        user: expect.objectContaining({
          email: "test@example.com"
        })
      })
    );
  });

  it("should include user information in the render", async () => {
    const testUser = {
      id: "user-123",
      email: "admin@example.com",
      roles: ["SYSTEM_ADMIN"]
    };
    req.user = testUser as any;

    const handler = GET[GET.length - 1];
    await handler(req as Request, res as Response, vi.fn());

    expect(res.render).toHaveBeenCalledWith(
      "system-admin-dashboard/index",
      expect.objectContaining({
        user: testUser
      })
    );
  });

  describe("User Communication Management tile", () => {
    it("should include the tile linking to the user communication management page in English", async () => {
      // Arrange
      const handler = GET[GET.length - 1];

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "system-admin-dashboard/index",
        expect.objectContaining({
          tiles: expect.arrayContaining([expect.objectContaining({ title: "User Communication Management", href: "/user-communication-management" })])
        })
      );
    });

    it("should include the tile linking to the user communication management page in Welsh", async () => {
      // Arrange
      req.query = { lng: "cy" };
      const handler = GET[GET.length - 1];

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(res.render).toHaveBeenCalledWith(
        "system-admin-dashboard/index",
        expect.objectContaining({
          tiles: expect.arrayContaining([
            expect.objectContaining({ title: "[WELSH TRANSLATION REQUIRED: 'User Communication Management']", href: "/user-communication-management" })
          ])
        })
      );
    });
  });

  describe("Communication banner", () => {
    it("should append the user's targeted messages to the all-users messages", async () => {
      // Arrange
      res.locals = { locale: "cy", communicationMessages: ["All users"] };
      vi.mocked(getUserMessages).mockResolvedValueOnce(["System admin message"]);
      const handler = GET[GET.length - 1];

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(getUserMessages).toHaveBeenCalledWith(req.user, "cy");
      expect(res.render).toHaveBeenCalledWith(
        "system-admin-dashboard/index",
        expect.objectContaining({ communicationMessages: ["All users", "System admin message"] })
      );
    });

    it("should render with only the all-users messages when the targeted lookup returns none", async () => {
      // Arrange
      res.locals = { communicationMessages: ["All users"] };
      const handler = GET[GET.length - 1];

      // Act
      await handler(req as Request, res as Response, vi.fn());

      // Assert
      expect(getUserMessages).toHaveBeenCalledWith(req.user, "en");
      expect(res.render).toHaveBeenCalledWith("system-admin-dashboard/index", expect.objectContaining({ communicationMessages: ["All users"] }));
    });
  });
});
