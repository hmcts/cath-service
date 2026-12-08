import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { GET } from "./index.js";

vi.mock("@hmcts/auth", () => ({
  requireRole: (roles: string[]) => ({ requiredRoles: roles }),
  USER_ROLES: { SYSTEM_ADMIN: "SYSTEM_ADMIN" }
}));

describe("bulk-create-media-accounts-confirmation", () => {
  describe("GET", () => {
    it("should restrict access to system admins", () => {
      // Assert
      expect(GET).toHaveLength(2);
      expect(GET[0]).toEqual({ requiredRoles: ["SYSTEM_ADMIN"] });
    });

    it("should permanently redirect to /system-admin-dashboard keeping the query string", () => {
      // Arrange
      const req = { originalUrl: "/bulk-create-media-accounts-confirmation?lng=cy" } as Request;
      const res = { redirect: vi.fn() } as unknown as Response;
      const handler = GET[GET.length - 1];

      // Act
      handler(req, res, vi.fn() as NextFunction);

      // Assert
      expect(res.redirect).toHaveBeenCalledWith(301, "/system-admin-dashboard?lng=cy");
    });
  });
});
