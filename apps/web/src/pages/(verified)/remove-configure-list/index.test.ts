import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { GET } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireAuth: () => "requireAuth",
  blockUserAccess: () => "blockUserAccess"
}));

describe("remove-configure-list", () => {
  describe("GET", () => {
    it("should require a signed-in verified user", () => {
      // Assert
      expect(GET).toHaveLength(3);
      expect(GET.slice(0, 2)).toEqual(["requireAuth", "blockUserAccess"]);
    });

    it("should permanently redirect to /subscription-configure-list-preview without removing anything", () => {
      // Arrange
      const req = { originalUrl: "/remove-configure-list?lng=cy", session: { emailSubscriptions: { pendingSubscriptions: ["1"] } } } as unknown as Request;
      const res = { redirect: vi.fn() } as unknown as Response;
      const handler = GET[GET.length - 1];

      // Act
      handler(req, res, vi.fn() as NextFunction);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith(301, "/subscription-configure-list-preview?lng=cy");
      expect(req.session.emailSubscriptions?.pendingSubscriptions).toEqual(["1"]);
    });
  });
});
